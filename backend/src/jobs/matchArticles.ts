import { createSupabaseAdminClient } from '@/lib/supabase/admin'
import { scoreArticleForProject } from '@/lib/scoring'
import { embedText, cosineSimilarity, parsePgVector } from '@/lib/embeddings'

/**
 * Steps 6-7 of the feed-processing workflow:
 *   6. Test new stories against active projects
 *   7. Relevant matches appear on the Dashboard (article_matches row,
 *      promoted to an `opportunities` row once the score crosses 85)
 *
 * Call this right after runFeedSync() so newly collected articles get
 * scored in the same cron tick.
 */
export async function runArticleMatching() {
  const supabase = createSupabaseAdminClient()

  // Articles that don't have a match row yet for at least one active project.
  const { data: articles, error: articlesError } = await supabase
    .from('articles')
    .select('id, headline, excerpt, publication, published_at, feed_source_id, embedding')
    .order('created_at', { ascending: false })
    .limit(500) // batch size per cron tick

  if (articlesError) throw articlesError
  if (!articles?.length) return { scored: 0, opportunitiesCreated: 0 }

  const { data: activeProjects, error: projectsError } = await supabase
    .from('projects')
    .select(
      `id, priority_publications,
       project_keywords(keyword),
       project_exclusions(keyword),
       project_entities(name),
       project_monitoring_settings(relevance_threshold, monitoring_enabled)`,
    )
    .eq('monitoring_status', 'active')

  if (projectsError) throw projectsError

  let scored = 0
  let opportunitiesCreated = 0

  // One profile embedding per project for this run, built from its
  // keywords + entities. Cheap to (re)compute each run since it's a
  // short piece of text and only happens once per project, not once per
  // article — unlike article embeddings, which are precomputed and
  // stored at feed-sync time (see feedSync.ts) since there are far more
  // of them and they don't change once written.
  const projectEmbeddingCache = new Map<string, number[]>()
  async function getProjectEmbedding(project: NonNullable<typeof activeProjects>[number]): Promise<number[]> {
    const cached = projectEmbeddingCache.get(project.id)
    if (cached) return cached

    const profileText = [
      ...(project.project_keywords ?? []).map((k: { keyword: string }) => k.keyword),
      ...(project.project_entities ?? []).map((e: { name: string }) => e.name),
    ].join(', ')

    const embedding = await embedText(profileText)
    projectEmbeddingCache.set(project.id, embedding)
    return embedding
  }

  for (const article of articles) {
    // Only test this article against projects that actually subscribe to
    // its feed source (via project_sources).
    const { data: subscribedProjectIds } = await supabase
      .from('project_sources')
      .select('project_id')
      .eq('feed_source_id', article.feed_source_id)

    const projectIdSet = new Set((subscribedProjectIds ?? []).map((p) => p.project_id))
    const relevantProjects = (activeProjects ?? []).filter((p) => projectIdSet.has(p.id))

    for (const project of relevantProjects) {
      const monitoringSettings = Array.isArray(project.project_monitoring_settings)
        ? project.project_monitoring_settings[0]
        : project.project_monitoring_settings

      if (monitoringSettings?.monitoring_enabled === false) continue

      // Skip if already scored.
      const { data: existingMatch } = await supabase
        .from('article_matches')
        .select('id')
        .eq('article_id', article.id)
        .eq('project_id', project.id)
        .maybeSingle()
      if (existingMatch) continue

      const isPriorityPublication = (project.priority_publications ?? []).some(
        (pub: string) => pub.toLowerCase() === (article.publication ?? '').toLowerCase(),
      )

      const articleEmbedding = parsePgVector(article.embedding as unknown as string | null)
      let semanticSimilarity: number | undefined
      if (articleEmbedding) {
        const projectEmbedding = await getProjectEmbedding(project)
        semanticSimilarity = cosineSimilarity(articleEmbedding, projectEmbedding)
      }

      const result = scoreArticleForProject({
        articleHeadline: article.headline,
        articleExcerpt: article.excerpt ?? '',
        publishedAt: article.published_at ? new Date(article.published_at) : null,
        publication: article.publication,
        isPriorityPublication,
        projectKeywords: (project.project_keywords ?? []).map((k: { keyword: string }) => k.keyword),
        projectEntities: (project.project_entities ?? []).map((e: { name: string }) => e.name),
        projectExclusions: (project.project_exclusions ?? []).map((e: { keyword: string }) => e.keyword),
        semanticSimilarity,
      })

      scored += 1

      const threshold = monitoringSettings?.relevance_threshold ?? 60
      if (result.isExcluded || result.score < threshold) continue

      const { data: match, error: matchError } = await supabase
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

      if (matchError || !match) continue

      if (result.tier === 'opportunity') {
        const { error: oppError } = await supabase.from('opportunities').insert({
          article_match_id: match.id,
          project_id: project.id,
          status: 'new',
        })
        if (!oppError) opportunitiesCreated += 1
      }
    }
  }

  return { scored, opportunitiesCreated }
}