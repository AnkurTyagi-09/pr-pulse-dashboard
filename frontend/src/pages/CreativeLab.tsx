import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { api, ApiError } from '../lib/api'

type Project = { id: string; name: string }

type Article = {
  id?: string
  headline: string
  excerpt: string | null
  publication: string | null
  original_url: string
  published_at?: string | null
}

type Match = {
  id: string
  project_id: string
  relevance_score: number
  matched_keywords: string[]
  matched_entities?: string[]
  is_priority_publication?: boolean
  is_time_sensitive?: boolean
  created_at: string
  articles?: Article | null
  article?: Article | null
}

type MatchesResponse =
  | Match[]
  | {
    matches?: Match[]
    signalFeed?: Match[]
    data?: Match[]
    relevanceThreshold?: number
    monitoringEnabled?: boolean
  }

type DirectionContent = {
  angle: string
  whyRelevantNow: string
  reactiveCommentary: string
  proactivePitch: string
  suggestedSpokesperson: string
  targetMedia: string[]
  talkingPoints: string[]
  supportingProofPoints: string[]
  sourceReferences: string[]
  claimsNeedingVerification: string[]
}

type PromoteResponse = {
  opportunity: {
    id: string
    article_match_id: string
    project_id: string
    status: string
  }
}

// NOTE: `id` here is an assumption — the generate endpoint's response wasn't
// previously typed with an id at all (that's the root cause of the bug: there
// was nothing to save). If your backend returns the new direction/version's
// id under a different key, update this type and the `generated.version.id`
// read in handleGenerate to match.
type GenerateResponse = {
  version: { id?: string; content: DirectionContent }
}

function readMatches(response: MatchesResponse): Match[] {
  if (Array.isArray(response)) return response
  return response.matches ?? response.signalFeed ?? response.data ?? []
}

function getArticle(match: Match): Article | null {
  return match.articles ?? match.article ?? null
}

/** Compact relevance ring for story cards — the same signature visual used
 * on the Dashboard, scaled down. Decorative only; the score itself is
 * untouched. */
function RelevanceRing({ score, size = 34 }: { score: number; size?: number }) {
  const stroke = 3
  const radius = (size - stroke * 2) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(Math.max(score, 0), 100)
  const offset = circumference * (1 - clamped / 100)
  const ring = clamped >= 80 ? '#0B5FFF' : clamped >= 50 ? '#2F73FF' : '#94A3B8'

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 text-ink">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#EAF2FF" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={ring}
        strokeWidth={stroke}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text x="50%" y="51%" dominantBaseline="middle" textAnchor="middle" fontSize={size * 0.32} fontWeight={700} fill="currentColor">
        {clamped}
      </text>
    </svg>
  )
}

export default function CreativeLab() {
  const { workspace } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const requestedProjectId = searchParams.get('projectId')
  const requestedMatchId = searchParams.get('matchId')

  const [projects, setProjects] = useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] =
    useState<string | null>(null)
  const [matches, setMatches] = useState<Match[]>([])
  const [selectedMatchId, setSelectedMatchId] =
    useState<string | null>(null)
  const [relevanceThreshold, setRelevanceThreshold] = useState(60)
  const [monitoringEnabled, setMonitoringEnabled] = useState(true)
  const [instructions, setInstructions] = useState('')
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<DirectionContent | null>(null)
  const [resultId, setResultId] = useState<string | null>(null)
  const [resultOpportunityId, setResultOpportunityId] = useState<string | null>(null)
  const [savingDirection, setSavingDirection] = useState(false)
  const [directionSaved, setDirectionSaved] = useState(false)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!workspace) return

    setError(null)

    api
      .get<{ projects: Project[] }>(
        `/api/projects?workspaceId=${workspace.id}`,
      )
      .then((response) => {
        const availableProjects = response.projects ?? []
        setProjects(availableProjects)

        const initialProjectId =
          requestedProjectId &&
            availableProjects.some(
              (project) => project.id === requestedProjectId,
            )
            ? requestedProjectId
            : availableProjects[0]?.id ?? null

        setSelectedProjectId(initialProjectId)

        if (
          initialProjectId &&
          initialProjectId !== requestedProjectId
        ) {
          setSearchParams(
            { projectId: initialProjectId },
            { replace: true },
          )
        }
      })
      .catch((err) => {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Failed to load projects.',
        )
      })
  }, [workspace?.id, requestedProjectId])

  useEffect(() => {
    if (!workspace?.id || !selectedProjectId) {
      setMatches([])
      setSelectedMatchId(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    setResult(null)

    api
      .get<MatchesResponse>(
        `/api/matches?workspaceId=${encodeURIComponent(
          workspace.id,
        )}&projectId=${encodeURIComponent(
          selectedProjectId,
        )}&limit=100`,
      )
      .then((response) => {
        const matchedStories = readMatches(response).filter(
          (match) => match.project_id === selectedProjectId,
        )

        if (
          !Array.isArray(response) &&
          typeof response.relevanceThreshold === 'number'
        ) {
          setRelevanceThreshold(response.relevanceThreshold)
        }

        if (
          !Array.isArray(response) &&
          typeof response.monitoringEnabled === 'boolean'
        ) {
          setMonitoringEnabled(response.monitoringEnabled)
        } else {
          setMonitoringEnabled(true)
        }

        setMatches(matchedStories)

        const initialMatchId =
          requestedMatchId &&
            matchedStories.some(
              (match) => match.id === requestedMatchId,
            )
            ? requestedMatchId
            : matchedStories[0]?.id ?? null

        setSelectedMatchId(initialMatchId)

        if (initialMatchId) {
          setSearchParams(
            {
              projectId: selectedProjectId,
              matchId: initialMatchId,
            },
            { replace: true },
          )
        } else {
          setSearchParams(
            { projectId: selectedProjectId },
            { replace: true },
          )
        }
      })
      .catch((err) => {
        setMatches([])
        setSelectedMatchId(null)

        setError(
          err instanceof ApiError
            ? err.message
            : 'Failed to load relevant stories.',
        )
      })
      .finally(() => setLoading(false))
  }, [workspace?.id, selectedProjectId])

  const selectedMatch = useMemo(
    () =>
      matches.find((match) => match.id === selectedMatchId) ?? null,
    [matches, selectedMatchId],
  )

  const handleProjectChange = (projectId: string) => {
    setSelectedProjectId(projectId)
    setSelectedMatchId(null)
    setResult(null)
    setResultId(null)
    setResultOpportunityId(null)
    setDirectionSaved(false)
    setSaveMessage(null)
    setRelevanceThreshold(60)

    setSearchParams(
      { projectId },
      { replace: true },
    )
  }

  const handleMatchSelect = (matchId: string) => {
    setSelectedMatchId(matchId)
    setResult(null)
    setResultId(null)
    setResultOpportunityId(null)
    setDirectionSaved(false)
    setSaveMessage(null)

    if (selectedProjectId) {
      setSearchParams(
        {
          projectId: selectedProjectId,
          matchId,
        },
        { replace: true },
      )
    }
  }

  const handleGenerate = async () => {
    if (!selectedMatchId) return

    setGenerating(true)
    setError(null)
    setResult(null)
    setResultId(null)
    setResultOpportunityId(null)
    setDirectionSaved(false)
    setSaveMessage(null)

    try {
      const promoted = await api.post<PromoteResponse>(
        `/api/matches/${selectedMatchId}/promote`,
      )

      const generated = await api.post<GenerateResponse>('/api/creative-lab/generate', {
        opportunityId: promoted.opportunity.id,
        userInstructions: instructions.trim() || undefined,
      })

      setResult(generated.version.content)
      setResultId(generated.version.id ?? null)
      setResultOpportunityId(promoted.opportunity.id)
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Generation failed. Please try again.',
      )
    } finally {
      setGenerating(false)
    }
  }

  const handleSaveDirection = async () => {
    if (!workspace || !selectedMatch || directionSaved) return

    // Prefer the direction/version's own id; fall back to the opportunity id
    // if the generate endpoint doesn't return one, so the button still does
    // something useful rather than silently failing.
    const originalRecordId = resultId ?? resultOpportunityId
    if (!originalRecordId) {
      setSaveMessage("Couldn't identify this direction to save — try regenerating.")
      return
    }

    setSavingDirection(true)
    setSaveMessage(null)
    try {
      await api.post('/api/saved', {
        workspaceId: workspace.id,
        projectId: selectedMatch.project_id,
        itemType: 'pr_direction',
        originalRecordId,
        status: 'new',
      })
      setDirectionSaved(true)
      setSaveMessage('Saved — find it under Saved Assets.')
    } catch (err) {
      setSaveMessage(err instanceof ApiError ? err.message : 'Failed to save this direction.')
    } finally {
      setSavingDirection(false)
    }
  }

  return (
    <div className="min-h-full min-w-0 overflow-x-hidden pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">

        <section className="mb-6 rounded-2xl border-t-2 border-t-[#0B5FFF] bg-surface-container-low p-4 sm:mb-8 sm:p-6 lg:mb-10 lg:p-7">
          <span className="mb-2 block font-label-caps text-label-caps text-[#0B5FFF]">
            Creative Lab
          </span>

          <h2 className="font-headline-lg text-[28px] leading-tight text-ink sm:text-headline-lg">
            Turn a relevant story into a PR direction
          </h2>

          <p className="mt-2 max-w-3xl font-body-sm text-body-sm text-slate">
            Showing stories for the selected project with a relevance score of{' '}
            <span className="font-semibold text-[#0B5FFF]">
              {relevanceThreshold}%
            </span>{' '}
            or higher.
          </p>

          <p className="mt-1 max-w-3xl font-metadata text-metadata text-slate">
            Change this threshold from Settings → Monitoring → Relevance filter.
          </p>

          {projects.length > 0 && (
            <select
              value={selectedProjectId ?? ''}
              onChange={(event) =>
                handleProjectChange(event.target.value)
              }
              className="mt-4 rounded-xl bg-canvas px-4 py-2.5 font-body-sm text-body-sm outline-none ring-1 ring-border focus:ring-2 focus:ring-[#0B5FFF]/30"
            >
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          )}
        </section>

        {error && (
          <div
            className="mb-6 rounded-xl bg-error/10 px-4 py-3 font-body-sm text-body-sm text-error"
            role="alert"
          >
            {error}
          </div>
        )}

        {!monitoringEnabled && !loading && (
          <div className="mb-6 rounded-2xl bg-surface-container-low p-5 ring-1 ring-border">
            <p className="font-body-sm font-semibold text-ink">
              Monitoring is disabled for this project.
            </p>
            <p className="mt-1 font-metadata text-metadata text-slate">
              Enable project monitoring from Settings to receive relevant stories.
            </p>
          </div>
        )}

        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-8">
          <div className="order-1 min-w-0 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-section-header text-section-header text-ink">
                Relevant stories
              </h3>

              {!loading && (
                <span className="font-metadata text-metadata text-slate">
                  {matches.length} matched
                </span>
              )}
            </div>

            {loading && (
              <div className="space-y-4">
                <div className="h-32 animate-pulse rounded-2xl bg-surface-container-low" />
                <div className="h-32 animate-pulse rounded-2xl bg-surface-container-low" />
              </div>
            )}

            {!loading &&
              monitoringEnabled &&
              matches.length === 0 && (
                <div className="rounded-2xl bg-surface-container-low p-6">
                  <p className="font-body-sm text-body-sm text-slate">
                    No stories currently meet the {relevanceThreshold}% relevance filter.
                  </p>
                  <p className="mt-2 font-metadata text-metadata text-slate">
                    Lower the Relevance filter in Settings, or wait for new RSS stories to be collected and scored.
                  </p>
                </div>
              )}

            {!loading &&
              matches.map((match) => {
                const article = getArticle(match)
                const isSelected =
                  match.id === selectedMatchId

                return (
                  <button
                    key={match.id}
                    type="button"
                    onClick={() =>
                      handleMatchSelect(match.id)
                    }
                    className={`flex w-full items-start gap-4 rounded-2xl p-5 text-left ring-1 transition-all duration-200 motion-reduce:transform-none ${isSelected
                        ? 'bg-gradient-to-r from-signal-blue-tint to-canvas ring-[#0B5FFF] shadow-[0_8px_20px_-10px_rgba(11,95,255,0.35)]'
                        : 'bg-canvas ring-border hover:-translate-y-px hover:translate-x-[2px] hover:bg-surface-container-low/60 hover:shadow-[0_8px_20px_-12px_rgba(17,24,39,0.14)]'
                      }`}
                  >
                    <RelevanceRing score={match.relevance_score} />
                    <div className="min-w-0 flex-1">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      {match.is_time_sensitive && (
                        <span className="rounded-full bg-error/10 px-2.5 py-1 font-label-caps text-[10px] text-error">
                          Time-sensitive
                        </span>
                      )}

                      {article?.publication && (
                        <span className="font-metadata text-metadata text-slate">
                          {article.publication}
                        </span>
                      )}
                    </div>

                    <h4 className="font-section-header text-[16px] text-ink">
                      {article?.headline ?? '(untitled story)'}
                    </h4>

                    {article?.excerpt && (
                      <p className="mt-1 line-clamp-2 font-body-sm text-body-sm text-slate">
                        {article.excerpt}
                      </p>
                    )}

                    {match.matched_keywords?.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-2">
                        {match.matched_keywords.map((keyword) => (
                          <span
                            key={keyword}
                            className="rounded-full bg-semantic-keyword/10 px-2.5 py-1 font-metadata text-metadata text-ink"
                          >
                            #{keyword}
                          </span>
                        ))}
                      </div>
                    )}

                    {(!match.matched_keywords ||
                      match.matched_keywords.length === 0) &&
                      (!match.matched_entities ||
                        match.matched_entities.length === 0) && (
                        <div className="mt-4">
                          <span className="rounded-full bg-[#0B5FFF]/10 px-2.5 py-1 font-metadata text-metadata text-[#0B5FFF]">
                            AI relevance match
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                )
              })}
          </div>

          <div className="order-2 min-w-0 space-y-6">
            <div className="overflow-hidden rounded-2xl bg-canvas ring-1 ring-border">
              <div className="relative overflow-hidden bg-ink px-4 py-5 sm:px-6 lg:px-7">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-[#0B5FFF]/25 blur-3xl"
                />
                <h3 className="relative flex items-center gap-2 font-section-header text-section-header text-white">
                  <span className="material-symbols-outlined text-[19px] text-[#2F73FF]">
                    edit_square
                  </span>
                  Campaign Architect
                </h3>
                <p className="relative mt-1 font-metadata text-metadata text-white/50">
                  AI-assisted PR direction workbench
                </p>
              </div>

              <div className="p-4 sm:p-6 lg:p-7">
              {selectedMatch && (
                <div className="mb-5 rounded-xl bg-surface-container-low p-4">
                  <p className="font-label-caps text-label-caps text-slate">
                    Selected story
                  </p>
                  <p className="mt-1 font-body-sm text-body-sm font-semibold text-ink">
                    {getArticle(selectedMatch)?.headline ?? '(untitled story)'}
                  </p>
                  <p className="mt-1 font-metadata text-metadata text-[#0B5FFF]">
                    {selectedMatch.relevance_score}% relevance
                  </p>
                </div>
              )}

              <label className="mb-2 block font-label-caps text-label-caps text-slate">
                Additional instructions (optional)
              </label>

              <textarea
                value={instructions}
                onChange={(event) =>
                  setInstructions(event.target.value)
                }
                rows={3}
                placeholder="Any specific angle, audience, or tone to steer toward…"
                className="mb-5 w-full rounded-xl bg-surface-container-low p-3 font-body-sm text-body-sm outline-none focus:ring-2 focus:ring-[#0B5FFF]/30"
              />

              <button
                type="button"
                onClick={handleGenerate}
                disabled={!selectedMatch || generating}
                className="group/generate relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-full bg-ink px-4 py-3.5 font-body-sm text-body-sm font-semibold text-white transition-all hover:bg-[#0B5FFF] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-white/20 opacity-0 transition-all duration-500 ease-out group-hover/generate:left-full group-hover/generate:opacity-100 motion-reduce:hidden"
                />
                {generating ? (
                  <>
                    <span className="material-symbols-outlined animate-spin text-[19px]">
                      autorenew
                    </span>
                    Generating...
                  </>
                ) : (
                  <>
                    Generate PR Direction
                    <span className="material-symbols-outlined text-[19px]">
                      bolt
                    </span>
                  </>
                )}
              </button>
              </div>
            </div>

            {generating && !result && (
              <div className="space-y-5 rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-6 lg:p-7">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-3 w-24 animate-pulse rounded-full bg-surface-container-low" />
                    <div className="h-4 w-full animate-pulse rounded-full bg-surface-container-low" />
                    <div className="h-4 w-4/5 animate-pulse rounded-full bg-surface-container-low" />
                  </div>
                ))}
              </div>
            )}

            {result && (
              <div className="space-y-5 rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-6 lg:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <h4 className="font-section-header text-section-header text-ink">Generated direction</h4>
                    {saveMessage && (
                      <p className="mt-1 font-metadata text-metadata text-slate">{saveMessage}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveDirection}
                    disabled={savingDirection || directionSaved}
                    className="flex shrink-0 items-center gap-2 rounded-full border border-border bg-white px-4 py-2 font-body-sm text-body-sm font-semibold text-ink transition-colors hover:bg-surface-container-low disabled:cursor-default disabled:opacity-80"
                  >
                    {savingDirection && (
                      <span className="material-symbols-outlined animate-spin text-[16px]">sync</span>
                    )}
                    {directionSaved ? (
                      <>
                        <span className="material-symbols-outlined text-[16px] text-semantic-saved">bookmark</span>
                        Saved
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[16px]">bookmark_border</span>
                        Save direction
                      </>
                    )}
                  </button>
                </div>

                <div>
                  <h4 className="mb-1 font-label-caps text-label-caps text-[#0B5FFF]">
                    Angle
                  </h4>
                  <p className="font-body-sm text-body-sm text-ink">
                    {result.angle}
                  </p>
                </div>

                <div>
                  <h4 className="mb-1 font-label-caps text-label-caps text-slate">
                    Why relevant now
                  </h4>
                  <p className="font-body-sm text-body-sm text-ink">
                    {result.whyRelevantNow}
                  </p>
                </div>

                <div>
                  <h4 className="mb-1 font-label-caps text-label-caps text-slate">
                    Reactive commentary
                  </h4>
                  <p className="font-body-sm text-body-sm text-ink">
                    {result.reactiveCommentary}
                  </p>
                </div>

                <div>
                  <h4 className="mb-1 font-label-caps text-label-caps text-slate">
                    Proactive pitch
                  </h4>
                  <p className="font-body-sm text-body-sm text-ink">
                    {result.proactivePitch}
                  </p>
                </div>

                {result.suggestedSpokesperson && (
                  <div>
                    <h4 className="mb-1 font-label-caps text-label-caps text-slate">
                      Suggested spokesperson
                    </h4>
                    <p className="font-body-sm text-body-sm text-ink">
                      {result.suggestedSpokesperson}
                    </p>
                  </div>
                )}

                {result.targetMedia?.length > 0 && (
                  <div>
                    <h4 className="mb-2 font-label-caps text-label-caps text-slate">
                      Target media
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {result.targetMedia.map((media) => (
                        <span
                          key={media}
                          className="rounded-full bg-surface-container-low px-3 py-1.5 font-metadata text-metadata text-ink"
                        >
                          {media}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {result.talkingPoints?.length > 0 && (
                  <div>
                    <h4 className="mb-2 font-label-caps text-label-caps text-slate">
                      Talking points
                    </h4>
                    <ul className="space-y-1.5">
                      {result.talkingPoints.map((point) => (
                        <li
                          key={point}
                          className="flex items-start gap-2 font-body-sm text-body-sm text-ink"
                        >
                          <span className="material-symbols-outlined shrink-0 text-[16px] text-[#0B5FFF]">
                            check_circle
                          </span>
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.supportingProofPoints?.length > 0 && (
                  <div>
                    <h4 className="mb-2 font-label-caps text-label-caps text-slate">
                      Supporting proof points
                    </h4>
                    <ul className="space-y-1.5">
                      {result.supportingProofPoints.map((point) => (
                        <li
                          key={point}
                          className="font-body-sm text-body-sm text-ink"
                        >
                          • {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.sourceReferences?.length > 0 && (
                  <div>
                    <h4 className="mb-2 font-label-caps text-label-caps text-slate">
                      Source references
                    </h4>
                    <ul className="space-y-1.5">
                      {result.sourceReferences.map((source) => (
                        <li
                          key={source}
                          className="break-words font-metadata text-metadata text-slate"
                        >
                          {source}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.claimsNeedingVerification?.length > 0 && (
                  <div className="rounded-xl bg-error/5 p-4">
                    <h4 className="mb-2 font-label-caps text-label-caps text-error">
                      Claims needing verification
                    </h4>
                    <ul className="space-y-1 font-body-sm text-body-sm text-ink">
                      {result.claimsNeedingVerification.map((claim) => (
                        <li key={claim}>{claim}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}