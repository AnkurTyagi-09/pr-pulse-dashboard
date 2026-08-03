import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling, ApiError } from '@/lib/auth'

type Params = { params: { opportunityId: string } }

/**
 * GET /api/opportunities/:opportunityId
 *
 * Response is deliberately split into `facts` (straight from the article),
 * `projectContext` (what the project profile says), and `recommendation`
 * (PR Pulse's own "why it matters" / "PR opportunity" text) — per the spec's
 * requirement to keep these three sources clearly separated on the page.
 */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const { data: opportunity, error } = await supabase
      .from('opportunities')
      .select(
        `id, status, why_it_matters, pr_opportunity_note, created_at,
         project_id, projects(name, client_description, sector),
         article_matches(
           id, relevance_score, is_time_sensitive, matched_keywords, matched_entities,
           articles(id, headline, excerpt, publication, author, published_at, original_url)
         )`,
      )
      .eq('id', params.opportunityId)
      .single()

    if (error) throw error
    if (!opportunity) throw new ApiError(404, 'Opportunity not found')

    const match = Array.isArray(opportunity.article_matches)
      ? opportunity.article_matches[0]
      : opportunity.article_matches

    const article = Array.isArray(match?.articles)
      ? match.articles[0]
      : match?.articles

    return NextResponse.json({
      id: opportunity.id,
      status: opportunity.status,
      facts: {
        headline: article?.headline,
        excerpt: article?.excerpt,
        publication: article?.publication,
        author: article?.author,
        publishedAt: article?.published_at,
        originalUrl: article?.original_url,
      },
      matching: {
        relevanceScore: match?.relevance_score,
        isTimeSensitive: match?.is_time_sensitive,
        matchedKeywords: match?.matched_keywords,
        matchedEntities: match?.matched_entities,
      },
      projectContext: opportunity.projects,
      recommendation: {
        whyItMatters: opportunity.why_it_matters,
        prOpportunityNote: opportunity.pr_opportunity_note,
      },
    })
  })
}