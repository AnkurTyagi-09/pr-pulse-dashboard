/**
 * Relevance scoring for article <-> project matches.
 *
 * Key protections:
 * - Keyword/entity/exclusion matching uses whole terms, not substring matching.
 *   Example: keyword "AI" matches "AI-powered" but NOT "trailer", "said",
 *   "retailer", "chair", or "OpenAI".
 * - Multi-word phrases still match normally.
 * - Semantic-only matching uses a stricter threshold, especially for very
 *   short/generic project profiles such as "AI".
 */

export type ScoringInput = {
  articleHeadline: string
  articleExcerpt: string
  publishedAt: Date | null
  publication: string | null
  isPriorityPublication: boolean
  projectKeywords: string[]
  projectEntities: string[]
  projectExclusions: string[]
  semanticSimilarity?: number
}

export type ScoringResult = {
  score: number
  matchedKeywords: string[]
  matchedEntities: string[]
  isExcluded: boolean
  isTimeSensitive: boolean
  tier: 'hidden' | 'relevant' | 'strong' | 'opportunity'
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

/**
 * Semantic similarity can be useful, but it should not create noisy matches.
 *
 * - 0.42: semantic bonus may contribute when there is already a literal
 *   keyword/entity match.
 * - 0.55+: required for semantic-only candidate matching.
 * - Short/generic profiles receive a stricter threshold.
 */
const SEMANTIC_BONUS_THRESHOLD = 0.42
const SEMANTIC_ONLY_THRESHOLD = 0.55
const SHORT_PROFILE_SEMANTIC_THRESHOLD = 0.72

function normalize(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Matches a complete keyword/entity/phrase instead of an arbitrary substring.
 *
 * Examples for keyword "AI":
 *   "AI adoption"       -> true
 *   "AI-powered tools"  -> true
 *   "Generative AI"     -> true
 *   "trailer"           -> false
 *   "said"              -> false
 *   "retailer"          -> false
 *   "OpenAI"            -> false
 */
function textContainsTerm(haystack: string, rawTerm: string): boolean {
  const text = normalize(haystack)
  const term = normalize(rawTerm)

  if (!text || !term) return false

  // Allow normal whitespace variation inside multi-word terms.
  const pattern = escapeRegExp(term).replace(/\s+/g, '\\s+')

  // Unicode-aware boundaries. This is safer than \b for international names
  // and prevents "AI" from matching inside "trailer".
  const regex = new RegExp(
    `(^|[^\\p{L}\\p{N}])${pattern}(?=$|[^\\p{L}\\p{N}])`,
    'iu',
  )

  return regex.test(text)
}

function findMatches(haystack: string, terms: string[]): string[] {
  const seen = new Set<string>()

  return terms.filter((term) => {
    const trimmed = term.trim()
    if (!trimmed) return false

    const key = normalize(trimmed)
    if (seen.has(key)) return false

    const matches = textContainsTerm(haystack, trimmed)
    if (matches) seen.add(key)

    return matches
  })
}

/** Full recency points under 24h, tapering to 0 by 14 days. */
function recencyScore(publishedAt: Date | null): number {
  if (!publishedAt) return 0

  const hoursAgo =
    (Date.now() - publishedAt.getTime()) / (1000 * 60 * 60)

  if (hoursAgo <= 24) return WEIGHTS.recency
  if (hoursAgo >= 24 * 14) return 0

  const fraction =
    1 - (hoursAgo - 24) / (24 * 14 - 24)

  return Math.round(WEIGHTS.recency * fraction)
}

const PR_RELEVANCE_SIGNAL_WORDS = [
  'launch',
  'announce',
  'announcement',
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

function semanticOnlyThreshold(input: ScoringInput): number {
  const profileTerms = [
    ...input.projectKeywords,
    ...input.projectEntities,
  ]
    .map((term) => normalize(term))
    .filter(Boolean)

  if (profileTerms.length === 0) {
    return 1
  }

  const uniqueTerms = Array.from(new Set(profileTerms))
  const totalAlphaNumericLength = uniqueTerms
    .join('')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .length

  // A project represented only by something very short/generic ("AI", "EV",
  // "IT", etc.) is too broad for normal semantic-only matching.
  if (
    uniqueTerms.length === 1 &&
    totalAlphaNumericLength <= 3
  ) {
    return SHORT_PROFILE_SEMANTIC_THRESHOLD
  }

  // Small profiles are still more prone to embedding noise.
  if (totalAlphaNumericLength < 8) {
    return 0.62
  }

  return SEMANTIC_ONLY_THRESHOLD
}

export function scoreArticleForProject(
  input: ScoringInput,
): ScoringResult {
  const combinedText =
    `${input.articleHeadline} ${input.articleExcerpt}`

  const matchedKeywords = findMatches(
    combinedText,
    input.projectKeywords,
  )

  const matchedEntities = findMatches(
    combinedText,
    input.projectEntities,
  )

  const isExcluded =
    findMatches(
      combinedText,
      input.projectExclusions,
    ).length > 0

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

  const hasLiteralMatch =
    matchedKeywords.length > 0 ||
    matchedEntities.length > 0

  const keywordScore =
    matchedKeywords.length > 0
      ? WEIGHTS.keywordMatch
      : 0

  const entityScore =
    matchedEntities.length > 0
      ? WEIGHTS.entityMatch
      : 0

  const recency = recencyScore(input.publishedAt)

  const priorityScore =
    input.isPriorityPublication
      ? WEIGHTS.priorityPublication
      : 0

  const headlineRelevance =
    findMatches(input.articleHeadline, [
      ...input.projectKeywords,
      ...input.projectEntities,
    ]).length > 0
      ? WEIGHTS.headlineRelevance
      : 0

  const prRelevance =
    PR_RELEVANCE_SIGNAL_WORDS.some((term) =>
      textContainsTerm(combinedText, term),
    )
      ? WEIGHTS.prRelevance
      : 0

  const similarity = Math.max(
    0,
    Math.min(1, input.semanticSimilarity ?? 0),
  )

  const semanticCandidateThreshold =
    semanticOnlyThreshold(input)

  // If we already have a literal match, semantic similarity can add a bonus
  // at a modest threshold. If there is no literal match, semantic similarity
  // must clear the much stricter semantic-only threshold.
  const semanticContributes =
    hasLiteralMatch
      ? similarity >= SEMANTIC_BONUS_THRESHOLD
      : similarity >= semanticCandidateThreshold

  const isSemanticMatch =
    !hasLiteralMatch &&
    similarity >= semanticCandidateThreshold

  const semanticScore = semanticContributes
    ? Math.round(
        WEIGHTS.semanticRelevance * similarity,
      )
    : 0

  const rawScore =
    keywordScore +
    entityScore +
    recency +
    priorityScore +
    headlineRelevance +
    prRelevance +
    semanticScore

  const score = Math.min(100, rawScore)

  const hoursAgo = input.publishedAt
    ? (Date.now() - input.publishedAt.getTime()) /
      (1000 * 60 * 60)
    : Infinity

  const isTimeSensitive =
    score >= 90 && hoursAgo < 24

  let tier: ScoringResult['tier'] = 'hidden'

  if (score >= 85) tier = 'opportunity'
  else if (score >= 75) tier = 'strong'
  else if (score >= 60) tier = 'relevant'

  return {
    score,
    matchedKeywords,
    matchedEntities,
    isExcluded,
    isTimeSensitive,
    tier,
    isSemanticMatch,
  }
}
