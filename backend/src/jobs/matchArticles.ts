import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { scoreArticleForProject } from '@/lib/scoring'
import {
  embedText,
  cosineSimilarity,
  parsePgVector,
} from '@/lib/embeddings'

/**
 * Scores collected RSS articles against active projects.
 *
 * IMPORTANT:
 * - Store every genuine candidate match with its calculated relevance score.
 * - Do NOT discard matches based on project relevance_threshold here.
 * - Creative Lab/API applies the user's current relevance threshold later.
 */
export async function runArticleMatching() {
  const supabase = createSupabaseAdminClient()

  const { data: articles, error: articlesError } = await supabase
    .from('articles')
    .select(`
      id,
      headline,
      excerpt,
      publication,
      published_at,
      feed_source_id,
      embedding
    `)
    .order('created_at', { ascending: false })
    .limit(500)

  if (articlesError) throw articlesError

  if (!articles?.length) {
    return {
      scored: 0,
      matchesCreated: 0,
      opportunitiesCreated: 0,
    }
  }

  const { data: activeProjects, error: projectsError } = await supabase
    .from('projects')
    .select(`
      id,
      priority_publications,
      project_keywords(keyword),
      project_exclusions(keyword),
      project_entities(name),
      project_monitoring_settings(
        relevance_threshold,
        monitoring_enabled
      )
    `)
    .eq('monitoring_status', 'active')

  if (projectsError) throw projectsError

  if (!activeProjects?.length) {
    return {
      scored: 0,
      matchesCreated: 0,
      opportunitiesCreated: 0,
    }
  }

  let scored = 0
  let matchesCreated = 0
  let opportunitiesCreated = 0

  const projectEmbeddingCache = new Map<string, number[]>()

  async function getProjectEmbedding(
    project: NonNullable<typeof activeProjects>[number],
  ): Promise<number[]> {
    const cached = projectEmbeddingCache.get(project.id)
    if (cached) return cached

    const profileText = [
      ...(project.project_keywords ?? []).map(
        (item: { keyword: string }) => item.keyword,
      ),
      ...(project.project_entities ?? []).map(
        (item: { name: string }) => item.name,
      ),
    ]
      .filter(Boolean)
      .join(', ')

    if (!profileText.trim()) {
      const empty: number[] = []
      projectEmbeddingCache.set(project.id, empty)
      return empty
    }

    const embedding = await embedText(profileText)
    projectEmbeddingCache.set(project.id, embedding)

    return embedding
  }

  for (const article of articles) {
    const {
      data: subscribedProjects,
      error: subscriptionError,
    } = await supabase
      .from('project_sources')
      .select('project_id')
      .eq('feed_source_id', article.feed_source_id)

    if (subscriptionError) {
      console.error('Failed to load project subscriptions', {
        feedSourceId: article.feed_source_id,
        error: subscriptionError,
      })
      continue
    }

    const subscribedProjectIds = new Set(
      (subscribedProjects ?? []).map((item) => item.project_id),
    )

    const relevantProjects = activeProjects.filter((project) =>
      subscribedProjectIds.has(project.id),
    )

    for (const project of relevantProjects) {
      const monitoringSettings =
        Array.isArray(project.project_monitoring_settings)
          ? project.project_monitoring_settings[0]
          : project.project_monitoring_settings

      if (monitoringSettings?.monitoring_enabled === false) {
        continue
      }

      const {
        data: existingMatch,
        error: existingMatchError,
      } = await supabase
        .from('article_matches')
        .select('id')
        .eq('article_id', article.id)
        .eq('project_id', project.id)
        .maybeSingle()

      if (existingMatchError) {
        console.error('Failed checking existing match', {
          articleId: article.id,
          projectId: project.id,
          error: existingMatchError,
        })
        continue
      }

      if (existingMatch) continue

      const isPriorityPublication = (
        project.priority_publications ?? []
      ).some(
        (publication: string) =>
          publication.toLowerCase() ===
          (article.publication ?? '').toLowerCase(),
      )

      const articleEmbedding = parsePgVector(
        article.embedding as unknown as string | null,
      )

      let semanticSimilarity: number | undefined

      if (articleEmbedding) {
        const projectEmbedding = await getProjectEmbedding(project)

        if (projectEmbedding.length > 0) {
          semanticSimilarity = cosineSimilarity(
            articleEmbedding,
            projectEmbedding,
          )
        }
      }

      const result = scoreArticleForProject({
        articleHeadline: article.headline,
        articleExcerpt: article.excerpt ?? '',
        publishedAt: article.published_at
          ? new Date(article.published_at)
          : null,
        publication: article.publication,
        isPriorityPublication,
        projectKeywords: (project.project_keywords ?? []).map(
          (item: { keyword: string }) => item.keyword,
        ),
        projectEntities: (project.project_entities ?? []).map(
          (item: { name: string }) => item.name,
        ),
        projectExclusions: (project.project_exclusions ?? []).map(
          (item: { keyword: string }) => item.keyword,
        ),
        semanticSimilarity,
      })

      scored += 1

      if (result.isExcluded) continue

      const isCandidate =
        result.matchedKeywords.length > 0 ||
        result.matchedEntities.length > 0 ||
        result.isSemanticMatch

      if (!isCandidate) continue

      const {
        data: match,
        error: matchError,
      } = await supabase
        .from('article_matches')
        .insert({
          article_id: article.id,
          project_id: project.id,
          matched_keywords: result.matchedKeywords,
          matched_entities: result.matchedEntities,
          is_priority_publication: isPriorityPublication,
          relevance_score: result.score,
          is_time_sensitive: result.isTimeSensitive,
        })
        .select()
        .single()

      if (matchError) {
        console.error('Failed creating article match', {
          articleId: article.id,
          projectId: project.id,
          score: result.score,
          error: matchError,
        })
        continue
      }

      if (!match) continue

      matchesCreated += 1

      // 85+ remains an automatically identified opportunity,
      // but Creative Lab visibility is controlled separately by relevance_threshold.
      if (result.tier === 'opportunity') {
        const { error: opportunityError } = await supabase
          .from('opportunities')
          .insert({
            article_match_id: match.id,
            project_id: project.id,
            status: 'new',
          })

        if (opportunityError) {
          console.error('Failed creating opportunity', {
            articleMatchId: match.id,
            projectId: project.id,
            error: opportunityError,
          })
        } else {
          opportunitiesCreated += 1
        }
      }
    }
  }

  console.log('Article matching completed', {
    scored,
    matchesCreated,
    opportunitiesCreated,
  })

  return {
    scored,
    matchesCreated,
    opportunitiesCreated,
  }
}
