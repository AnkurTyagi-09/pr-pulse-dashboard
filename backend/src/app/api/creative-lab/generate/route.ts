import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'
import { generate, estimateCostUsd } from '@/lib/ai/provider'
import { buildCreativeLabPrompt, CREATIVE_LAB_SYSTEM_PROMPT } from '@/lib/ai/prompt'

const schema = z.object({
  opportunityId: z.string().uuid(),
  userInstructions: z.string().optional(),
})

function currentWeekStart(): string {
  const now = new Date()
  const day = now.getUTCDay()
  const diff = now.getUTCDate() - day + (day === 0 ? -6 : 1) // Monday as week start
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), diff))
  return monday.toISOString().slice(0, 10)
}

/**
 * POST /api/creative-lab/generate
 *
 * 1. Checks the workspace's weekly AI generation limit (enforced here,
 *    server-side — never trust a frontend disable state).
 * 2. Loads the opportunity + project context + approved spokesperson/proof
 *    points/claims-to-avoid.
 * 3. Builds a controlled prompt (see src/lib/ai/prompt.ts) and calls the
 *    configured AI provider.
 * 4. Saves the result as a new pr_direction + pr_direction_version, plus
 *    generation_sources so every cited fact traces back to something real.
 * 5. Records token usage / estimated cost against this week's ai_usage row.
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const body = schema.parse(await request.json())

    const { data: opportunity, error: oppError } = await supabase
      .from('opportunities')
      .select(
        `id, project_id,
         projects(name, client_description, sector, workspace_id, priority_publications),
         article_matches(articles(headline, excerpt, publication, original_url, published_at))`,
      )
      .eq('id', body.opportunityId)
      .single()

    if (oppError || !opportunity) throw new ApiError(404, 'Opportunity not found')

    const project = opportunity.projects as any
    const workspaceId = project.workspace_id

    // --- 1. Enforce weekly AI limit -----------------------------------
    const weekStart = currentWeekStart()
    const [{ data: usageRow }, { data: workspaceSettings }] = await Promise.all([
      supabase
        .from('ai_usage')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('user_id', user.id)
        .eq('week_start', weekStart)
        .maybeSingle(),
      supabase.from('workspace_settings').select('ai_usage_limit_per_week').eq('workspace_id', workspaceId).maybeSingle(),
    ])

    const weeklyLimit = workspaceSettings?.ai_usage_limit_per_week ?? 50
    const usedSoFar = usageRow?.generations_count ?? 0
    if (usedSoFar >= weeklyLimit) {
      throw new ApiError(429, `Weekly AI generation limit reached (${weeklyLimit}/week).`)
    }

    // --- 2. Gather approved project context ---------------------------
    const [{ data: spokespersons }, { data: proofPoints }, { data: claims }] = await Promise.all([
      supabase
        .from('project_spokespersons')
        .select('name, title')
        .eq('project_id', opportunity.project_id)
        .eq('is_approved', true)
        .limit(1),
      supabase.from('project_proof_points').select('content').eq('project_id', opportunity.project_id).eq('is_approved', true),
      supabase.from('project_claims_to_avoid').select('claim').eq('project_id', opportunity.project_id),
    ])

    const article = Array.isArray(opportunity.article_matches)
      ? opportunity.article_matches[0]?.articles
      : (opportunity.article_matches as any)?.articles

    const prompt = buildCreativeLabPrompt({
      article: {
        headline: article?.headline ?? '',
        excerpt: article?.excerpt ?? '',
        publication: article?.publication ?? null,
        originalUrl: article?.original_url ?? '',
        publishedAt: article?.published_at ?? null,
      },
      project: {
        name: project.name,
        clientDescription: project.client_description,
        sector: project.sector,
      },
      spokesperson: spokespersons?.[0] ?? null,
      proofPoints: (proofPoints ?? []).map((p) => p.content),
      claimsToAvoid: (claims ?? []).map((c) => c.claim),
      targetMedia: project.priority_publications ?? [],
      userInstructions: body.userInstructions,
    })

    // --- 3. Call the AI provider ---------------------------------------
    const result = await generate({ systemPrompt: CREATIVE_LAB_SYSTEM_PROMPT, userPrompt: prompt })

    let content: unknown
    try {
      content = JSON.parse(result.text)
    } catch {
      throw new ApiError(502, 'AI provider returned malformed output. Please try again.')
    }

    // --- 4. Persist as a new direction + version ------------------------
    const { data: direction, error: directionError } = await supabase
      .from('pr_directions')
      .insert({ opportunity_id: body.opportunityId, project_id: opportunity.project_id, created_by: user.id, status: 'draft' })
      .select()
      .single()

    if (directionError) throw directionError

    const { data: version, error: versionError } = await supabase
      .from('pr_direction_versions')
      .insert({ pr_direction_id: direction.id, version_number: 1, content, created_by: user.id })
      .select()
      .single()

    if (versionError) throw versionError

    // Previously this update's result wasn't checked at all — if it failed
    // silently (e.g. an RLS policy blocking UPDATE on pr_directions), every
    // direction would be created with current_version_id permanently null,
    // which is exactly what breaks the Saved page preview downstream. Now
    // it throws like every other write in this handler, so a real failure
    // here surfaces immediately instead of manifesting as "Untitled" three
    // steps later.
    const { error: updateError } = await supabase
      .from('pr_directions')
      .update({ current_version_id: version.id })
      .eq('id', direction.id)

    if (updateError) throw updateError

    // Reflect the update in the object we return too, so the API response
    // matches what's actually in the database instead of showing the
    // pre-update (current_version_id: null) snapshot.
    direction.current_version_id = version.id

    const sourceRefs = [
      { source_type: 'article', reference: article?.original_url ?? 'unknown' },
      ...(proofPoints ?? []).map((p) => ({ source_type: 'proof_point', reference: p.content })),
    ]
    if (sourceRefs.length) {
      await supabase
        .from('generation_sources')
        .insert(sourceRefs.map((s) => ({ ...s, pr_direction_version_id: version.id })))
    }

    // --- 5. Record usage --------------------------------------------------
    const cost = estimateCostUsd(result.totalTokens)
    await supabase.from('ai_usage').upsert(
      {
        workspace_id: workspaceId,
        user_id: user.id,
        week_start: weekStart,
        tokens_used: (usageRow?.tokens_used ?? 0) + result.totalTokens,
        generations_count: usedSoFar + 1,
        estimated_cost_usd: (usageRow?.estimated_cost_usd ?? 0) + cost,
      },
      { onConflict: 'workspace_id,user_id,week_start' },
    )

    return NextResponse.json({ direction, version }, { status: 201 })
  })
}