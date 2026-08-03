/**
 * Relevance scoring for article <-> project matches.
 *
 * Weights and thresholds come directly from the PR Pulse backend spec:
 *
 *   Factor                              Weight
 *   Direct keyword match                   30
 *   Client, competitor or sector match      20
 *   Recency                                 15
 *   Priority publication                    10
 *   Headline relevance                      10
 *   PR relevance                            15
 *
 * Plus one addition on top of the original spec:
 *
 *   Semantic relevance (bonus)            +20
 *
 * Semantic relevance catches articles that are topically related to a
 * project even when no literal keyword/entity string appears — e.g. a
 * project tracking "electric vehicles" should get credit for an article
 * about "EV battery supply chains" even though the exact phrase never
 * appears. It's computed as cosine similarity between the article's
 * embedding and a profile embedding built from the project's keywords +
 * entities (see matchArticles.ts), then added as a bonus ON TOP of the
 * existing keyword/entity scoring rather than replacing it — an article
 * with a real keyword hit still scores at least as high as before.
 * The final score is capped at 100 so the existing tier thresholds below
 * stay meaningful.
 *
 *   < 60        hidden by default
 *   60-74       relevant story
 *   75-84       strong match
 *   85+         potential PR opportunity
 *   90+ and recent (< 24h)  time-sensitive
 */

export type ScoringInput = {
  articleHeadline: string
  articleExcerpt: string
  publishedAt: Date | null
  publication: string | null
  isPriorityPublication: boolean
  projectKeywords: string[]
  projectEntities: string[] // client + competitor names
  projectExclusions: string[]
  /**
   * Cosine similarity (0-1) between this article's embedding and the
   * project's profile embedding. Optional — if omitted (e.g. either
   * embedding wasn't available), semantic scoring is simply skipped and
   * behavior matches the original keyword-only scoring exactly.
   */
  semanticSimilarity?: number
}

export type ScoringResult = {
  score: number
  matchedKeywords: string[]
  matchedEntities: string[]
  isExcluded: boolean
  isTimeSensitive: boolean
  tier: 'hidden' | 'relevant' | 'strong' | 'opportunity'
  /** True when semantic similarity contributed meaningfully to this score — useful for a future "AI-detected relevance" badge in the UI. */
  isSemanticMatch: boolean
}

const WEIGHTS = {
  keywordMatch: 30,
  entityMatch: 20,
  recency: 15,
  priorityPublication: 10,
  headlineRelevance: 10,
  prRelevance: 15,
  semanticRelevance: 20,
}

// Below this cosine similarity, treat two pieces of text as unrelated
// rather than awarding partial semantic credit — low similarity scores
// are mostly noise, not a meaningful "somewhat related" signal.
const SEMANTIC_SIMILARITY_THRESHOLD = 0.35

function textIncludes(haystack: string, needle: string) {
  return haystack.toLowerCase().includes(needle.toLowerCase())
}

function findMatches(haystack: string, terms: string[]) {
  return terms.filter((term) => term.trim().length > 0 && textIncludes(haystack, term))
}

/** Simple recency curve: full marks under 24h, tapering to 0 by 14 days. */
function recencyScore(publishedAt: Date | null): number {
  if (!publishedAt) return 0
  const hoursAgo = (Date.now() - publishedAt.getTime()) / (1000 * 60 * 60)
  if (hoursAgo <= 24) return WEIGHTS.recency
  if (hoursAgo >= 24 * 14) return 0
  const fraction = 1 - (hoursAgo - 24) / (24 * 14 - 24)
  return Math.round(WEIGHTS.recency * fraction)
}

/**
 * "Headline relevance" and "PR relevance" are the two more editorial
 * factors in the spec. Approximated here as:
 *   - headline relevance: do matched keywords/entities appear in the
 *     headline itself (not just the excerpt)?
 *   - PR relevance: does the excerpt contain language that tends to
 *     correlate with a usable PR angle (announcements, data, regulation,
 *     market shifts)? This is a placeholder heuristic — swap in a real
 *     classifier or an AI call if/when volume justifies the cost.
 */
const PR_RELEVANCE_SIGNAL_WORDS = [
  'launch',
  'announce',
  'report',
  'survey',
  'regulation',
  'policy',
  'funding',
  'partnership',
  'acquisition',
  'ranking',
  'study',
  'data shows',
]

export function scoreArticleForProject(input: ScoringInput): ScoringResult {
  const combinedText = `${input.articleHeadline} ${input.articleExcerpt}`

  const matchedKeywords = findMatches(combinedText, input.projectKeywords)
  const matchedEntities = findMatches(combinedText, input.projectEntities)
  const isExcluded = findMatches(combinedText, input.projectExclusions).length > 0

  if (isExcluded) {
    return {
      score: 0,
      matchedKeywords: [],
      matchedEntities: [],
      isExcluded: true,
      isTimeSensitive: false,
      tier: 'hidden',
      isSemanticMatch: false,
    }
  }

  const keywordScore = matchedKeywords.length > 0 ? WEIGHTS.keywordMatch : 0
  const entityScore = matchedEntities.length > 0 ? WEIGHTS.entityMatch : 0
  const recency = recencyScore(input.publishedAt)
  const priorityScore = input.isPriorityPublication ? WEIGHTS.priorityPublication : 0

  const headlineRelevance =
    findMatches(input.articleHeadline, [...input.projectKeywords, ...input.projectEntities]).length > 0
      ? WEIGHTS.headlineRelevance
      : 0

  const prRelevance =
    PR_RELEVANCE_SIGNAL_WORDS.some((word) => textIncludes(combinedText, word)) ? WEIGHTS.prRelevance : 0

  const similarity = input.semanticSimilarity ?? 0
  const isSemanticMatch = similarity >= SEMANTIC_SIMILARITY_THRESHOLD
  // Scaled bonus, not all-or-nothing — a similarity of 0.9 earns more
  // than one of 0.4, both above the threshold.
  const semanticScore = isSemanticMatch ? Math.round(WEIGHTS.semanticRelevance * Math.min(1, similarity)) : 0

  const rawScore = keywordScore + entityScore + recency + priorityScore + headlineRelevance + prRelevance + semanticScore
  // Capped at 100 — semantic relevance is an additive bonus on top of the
  // original spec's factors, so without a cap a strong keyword match plus
  // a strong semantic match could otherwise exceed 100 and blow past the
  // existing tier thresholds below.
  const score = Math.min(100, rawScore)

  const hoursAgo = input.publishedAt ? (Date.now() - input.publishedAt.getTime()) / (1000 * 60 * 60) : Infinity
  const isTimeSensitive = score >= 90 && hoursAgo < 24

  let tier: ScoringResult['tier'] = 'hidden'
  if (score >= 85) tier = 'opportunity'
  else if (score >= 75) tier = 'strong'
  else if (score >= 60) tier = 'relevant'

  return { score, matchedKeywords, matchedEntities, isExcluded, isTimeSensitive, tier, isSemanticMatch }
}