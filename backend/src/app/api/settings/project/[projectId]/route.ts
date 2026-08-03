import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const updateSchema = z.object({
  relevanceThreshold: z.number().int().min(0).max(100).optional(),
  monitoringEnabled: z.boolean().optional(),
  autoClassification: z.boolean().optional(),
  defaultTargetMedia: z.array(z.string()).optional(),
})

type Params = { params: { projectId: string } }

/** GET /api/settings/project/:projectId — monitoring behavior for this project. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { data, error } = await supabase
      .from('project_monitoring_settings')
      .select('*')
      .eq('project_id', params.projectId)
      .maybeSingle()
    if (error) throw error
    return NextResponse.json({ settings: data })
  })
}

/**
 * PATCH /api/settings/project/:projectId
 * Changing relevanceThreshold immediately affects which matches are
 * visible on the Dashboard (article_matches below the threshold stay
 * hidden) — no reprocessing needed since scoring already happened.
 */
export async function PATCH(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const body = updateSchema.parse(await request.json())

    const { data: before } = await supabase
      .from('project_monitoring_settings')
      .select('*')
      .eq('project_id', params.projectId)
      .maybeSingle()

    const { data, error } = await supabase
      .from('project_monitoring_settings')
      .upsert(
        {
          project_id: params.projectId,
          ...(body.relevanceThreshold !== undefined && { relevance_threshold: body.relevanceThreshold }),
          ...(body.monitoringEnabled !== undefined && { monitoring_enabled: body.monitoringEnabled }),
          ...(body.autoClassification !== undefined && { auto_classification: body.autoClassification }),
          ...(body.defaultTargetMedia && { default_target_media: body.defaultTargetMedia }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'project_id' },
      )
      .select()
      .single()

    if (error) throw error

    const { data: project } = await supabase.from('projects').select('workspace_id').eq('id', params.projectId).single()
    if (project) {
      await supabase.from('settings_audit_logs').insert({
        workspace_id: project.workspace_id,
        user_id: user.id,
        setting_key: `project_monitoring_settings:${params.projectId}`,
        old_value: before ?? null,
        new_value: data,
      })
    }

    return NextResponse.json({ settings: data })
  })
}
