import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { api, ApiError } from '../lib/api'

type SignalMatch = {
  id: string
  relevance_score: number
  is_time_sensitive: boolean
  matched_keywords: string[]
  project_id: string
  projects: { name: string } | null
  opportunities: { id: string; status: string } | { id: string; status: string }[] | null
  articles: {
    headline: string
    excerpt: string | null
    publication: string | null
    published_at: string | null
    original_url: string
  } | null
}

type DashboardResponse = {
  newStories: number
  relevantMatches: number
  prOpportunities: number
  savedCount: number
  signalFeed: SignalMatch[]
  monitoringStatus: string
  aiAllowance: { used: number; limit: number; remaining: number } | null
}

type SortMode = 'relevance' | 'recent'

// Single restrained accent — Trust Blue, the product's one interactive
// accent color (see Sidebar/TopNav/Projects). Every tinted surface on this
// page is a tonal variant of this one hue rather than a rotating rainbow,
// which is what keeps a dense data screen feeling calm and "one product."
const ACCENT = '#0B5FFF' // trust-blue-600
const ACCENT_MID = '#2F73FF' // trust-blue-500, mid-relevance ring

// Every stat tile shares the same neutral white surface and the same
// accent hue — only the icon differs. Consistency here reads as
// "product," rotating candy colors reads as "template."
const STAT_ICON_BG = 'bg-signal-blue-tint'
const STAT_ICON_COLOR = 'text-secondary'

function timeAgo(iso: string | null) {
  if (!iso) return 'Unknown time'
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function isToday(iso: string | null) {
  if (!iso) return false
  return (Date.now() - new Date(iso).getTime()) / 86400000 < 1
}

function getOpportunity(match: SignalMatch) {
  return Array.isArray(match.opportunities) ? match.opportunities[0] : match.opportunities
}

/**
 * Small relevance-score ring — the page's one signature visual, tying back
 * to "Pulse". Draws itself in on first render and grows a soft halo once a
 * signal clears the high-relevance threshold, per the PR Pulse visual
 * language spec (section 12) — decorative only, the relevance number and
 * scoring logic are untouched.
 */
function PulseRing({ score, size = 40, halo = false }: { score: number; size?: number; halo?: boolean }) {
  const stroke = 3.5
  const radius = (size - stroke * 2) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(Math.max(score, 0), 100)
  const targetOffset = circumference * (1 - clamped / 100)
  // Tonal scale of the single accent hue, not a rotating rainbow — high
  // relevance is simply "more saturated," not "a different color family."
  const ring = clamped >= 80 ? ACCENT : clamped >= 50 ? ACCENT_MID : '#94A3B8'
  const track = '#EAF2FF'
  const showHalo = halo && clamped >= 80

  const [offset, setOffset] = useState(circumference)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOffset(targetOffset))
    return () => cancelAnimationFrame(frame)
  }, [targetOffset])

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {showHalo && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-[#0B5FFF]/25 blur-md motion-reduce:hidden"
        />
      )}
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="relative text-ink">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={track} strokeWidth={stroke} />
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
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
        <text
          x="50%"
          y="51%"
          dominantBaseline="middle"
          textAnchor="middle"
          fontSize={size * 0.3}
          fontWeight={700}
          fill="currentColor"
        >
          {clamped}
        </text>
      </svg>
    </div>
  )
}

type ProjectGroup = {
  projectId: string
  projectName: string
  signals: SignalMatch[]
  opportunityCount: number
  newCount: number
  topScore: number
}

export default function Dashboard() {
  const { workspace } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState<DashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [generateMessage, setGenerateMessage] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedMatchIds, setSavedMatchIds] = useState<Set<string>>(new Set())

  const [searchQuery, setSearchQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('relevance')
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set())
  const [hasAutoExpanded, setHasAutoExpanded] = useState(false)

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  useEffect(() => {
    if (!workspace) return
    let cancelled = false
    setLoading(true)
    setError(null)

    const load = async () => {
      // Respect the period saved in Settings → Monitoring → "Default
      // dashboard period". Falls back to 7d if preferences haven't been
      // set yet or fail to load — that failure shouldn't block the
      // Dashboard from loading at all.
      let period = '7d'
      try {
        const prefs = await api.get<{ preferences: { default_dashboard_period: string } | null }>(
          '/api/settings/preferences',
        )
        if (prefs.preferences?.default_dashboard_period) {
          period = prefs.preferences.default_dashboard_period
        }
      } catch {
        // non-critical — keep the 7d fallback
      }

      if (cancelled) return

      try {
        const res = await api.get<DashboardResponse>(
          `/api/dashboard?workspaceId=${workspace.id}&projectId=all&period=${period}`,
        )
        if (cancelled) return
        setData(res)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : 'Failed to load dashboard data.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
    }
  }, [workspace])

  const filteredFeed = useMemo(() => {
    if (!data) return []
    const query = searchQuery.trim().toLowerCase()
    if (!query) return data.signalFeed
    return data.signalFeed.filter((s) => {
      const haystack = [
        s.articles?.headline ?? '',
        s.articles?.excerpt ?? '',
        s.projects?.name ?? '',
        ...s.matched_keywords,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })
  }, [data, searchQuery])

  // The core reorganization: signals are grouped by project first, not
  // dumped into one flat feed. Each project becomes its own accordion
  // section so the page reads as "here's what's happening per project,"
  // not "here's every signal, pick one" — that flat pick-one shape is what
  // Creative Lab owns.
  const projectGroups = useMemo<ProjectGroup[]>(() => {
    const byProject = new Map<string, ProjectGroup>()

    filteredFeed.forEach((signal) => {
      const key = signal.project_id
      const name = signal.projects?.name ?? 'Unassigned'
      if (!byProject.has(key)) {
        byProject.set(key, {
          projectId: key,
          projectName: name,
          signals: [],
          opportunityCount: 0,
          newCount: 0,
          topScore: 0,
        })
      }
      const group = byProject.get(key)!
      group.signals.push(signal)
      if (getOpportunity(signal)) group.opportunityCount += 1
      if (isToday(signal.articles?.published_at ?? null)) group.newCount += 1
      group.topScore = Math.max(group.topScore, signal.relevance_score)
    })

    const groups = Array.from(byProject.values()).map((group) => ({
      ...group,
      signals: [...group.signals].sort((a, b) => {
        if (sortMode === 'relevance') return b.relevance_score - a.relevance_score
        const aTime = a.articles?.published_at ? new Date(a.articles.published_at).getTime() : 0
        const bTime = b.articles?.published_at ? new Date(b.articles.published_at).getTime() : 0
        return bTime - aTime
      }),
    }))

    // Projects with opportunities waiting, then highest relevance, surface first —
    // the whole point of grouping is "which project needs my attention," in order.
    return groups.sort((a, b) => {
      if (b.opportunityCount !== a.opportunityCount) return b.opportunityCount - a.opportunityCount
      return b.topScore - a.topScore
    })
  }, [filteredFeed, sortMode])

  // Auto-expand the projects that actually have something worth surfacing
  // (an opportunity waiting) the first time data loads, so the page opens
  // useful without every section needing a manual click.
  useEffect(() => {
    if (hasAutoExpanded || projectGroups.length === 0) return
    const withOpportunities = projectGroups.filter((g) => g.opportunityCount > 0).map((g) => g.projectId)
    setExpandedProjects(new Set(withOpportunities.length > 0 ? withOpportunities : [projectGroups[0].projectId]))
    setHasAutoExpanded(true)
  }, [projectGroups, hasAutoExpanded])

  const toggleProject = (projectId: string) => {
    setExpandedProjects((prev) => {
      const next = new Set(prev)
      if (next.has(projectId)) next.delete(projectId)
      else next.add(projectId)
      return next
    })
  }

  const pulseSummary = data
    ? `${data.newStories} new ${data.newStories === 1 ? 'story matches' : 'stories match'} your keywords this week` +
      (data.prOpportunities > 0
        ? `, ${data.prOpportunities} ready to develop.`
        : ' — nothing at opportunity threshold yet.')
    : ''

  const handleAddToLab = async (signal: SignalMatch) => {
    if (!workspace || savedMatchIds.has(signal.id)) return
    const opportunity = getOpportunity(signal)
    const itemType = opportunity ? 'opportunity' : 'story'
    const itemId = opportunity ? opportunity.id : signal.id

    setSavingId(signal.id)
    setGenerateMessage(null)
    try {
      await api.post('/api/saved', {
        workspaceId: workspace.id,
        projectId: signal.project_id,
        itemType,
        originalRecordId: itemId,
        status: 'new',
      })
      setSavedMatchIds((prev) => new Set(prev).add(signal.id))
      setGenerateMessage('Saved — find it under Saved Assets.')
    } catch (err) {
      setGenerateMessage(err instanceof ApiError ? err.message : 'Failed to save this item.')
    } finally {
      setSavingId(null)
    }
  }

  const summaryStats = data
    ? [
        { label: 'New Stories', value: data.newStories, icon: 'rss_feed' },
        { label: 'Relevant Matches', value: data.relevantMatches, icon: 'target' },
        { label: 'PR Opportunities', value: data.prOpportunities, badge: 'AI', icon: 'auto_awesome' },
        { label: 'Saved', value: data.savedCount, icon: 'bookmark' },
      ]
    : []

  const isLive = data?.monitoringStatus === 'active'

  return (
    <div className="min-h-full min-w-0 overflow-x-hidden bg-canvas pb-[max(1rem,env(safe-area-inset-bottom))]">
      {/* Dashboard Header Section */}
      <section className="px-4 pb-6 pt-6 sm:px-6 sm:pb-8 sm:pt-8 lg:px-10 lg:pt-10">
        <div className="relative mb-6 overflow-hidden rounded-2xl bg-ink p-5 shadow-[0_12px_30px_-12px_rgba(6,27,58,0.55)] sm:p-8">
          {/* One quiet accent glow, not a field of candy-colored orbs. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-[#0B5FFF]/25 blur-3xl"
          />
          {/* Extremely subtle perspective grid, per the background system spec. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.05]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.5) 1px, transparent 1px)',
              backgroundSize: '32px 32px',
            }}
          />

          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <p className="font-label-caps text-[11px] uppercase tracking-[0.16em] text-white/50">
                  Workspace overview
                </p>
                {!loading && data && (
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isLive ? 'bg-[#2F73FF] motion-safe:animate-pulse' : 'bg-white/30'
                      }`}
                    />
                    <span className="font-label-caps text-[10px] uppercase tracking-[0.16em] text-white/50">
                      {isLive ? 'Live monitoring' : 'Monitoring paused'}
                    </span>
                  </span>
                )}
              </div>
              <h2 className="font-headline-lg text-[28px] leading-tight text-white sm:text-headline-lg">
                Your PR Pulse
              </h2>
              <p className="mt-2 font-body-sm text-body-sm text-white/60">{today}</p>
              {!loading && data && (
                <p className="mt-3 font-body-sm text-body-sm font-medium text-white/90">{pulseSummary}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate('/projects?create=true')}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 font-body-sm text-body-sm font-semibold text-ink transition-all duration-200 hover:-translate-y-px hover:bg-white/90 active:scale-[0.98] motion-reduce:transform-none sm:w-auto sm:shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              Create Project
            </button>
          </div>

          {/* Decorative signal waveform — purely ambient, echoes the product's
              "signal" language without implying live data beyond what's shown above. */}
          <div aria-hidden="true" className="relative mt-6 flex items-end gap-1 opacity-40">
            {[6, 10, 5, 14, 8, 16, 7, 11, 6, 13, 9, 5].map((h, i) => (
              <span
                key={i}
                className="w-1 rounded-full bg-[#2F73FF] motion-safe:animate-pulse"
                style={{ height: h, animationDelay: `${i * 90}ms`, animationDuration: '2.4s' }}
              />
            ))}
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-xl bg-error/10 px-4 py-3 font-body-sm text-body-sm text-error ring-1 ring-error/20">
            {error}
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl bg-white" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {summaryStats.map((stat) => (
              <div
                key={stat.label}
                className="group relative flex items-start gap-3 overflow-hidden rounded-xl border border-border bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)] transition-all duration-200 ease-out hover:-translate-y-[3px] hover:shadow-[0_16px_32px_-14px_rgba(6,27,58,0.18)] motion-reduce:transform-none sm:p-5"
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[2px] scale-x-0 bg-[#0B5FFF] transition-transform duration-200 ease-out group-hover:scale-x-100"
                />
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${STAT_ICON_BG}`}>
                  <span className={`material-symbols-outlined text-[18px] ${STAT_ICON_COLOR}`}>{stat.icon}</span>
                </span>
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                    <span className="font-[Geist] text-stat-number text-ink">{stat.value}</span>
                    {stat.badge && (
                      <span className="rounded-full bg-[#F0EEFF] px-2 py-0.5 text-[10px] font-bold tracking-wide text-[#6558D9]">
                        {stat.badge}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-label-caps text-label-caps text-slate">{stat.label}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {data?.aiAllowance && (
          <p className="mt-4 font-metadata text-metadata text-slate">
            {data.aiAllowance.remaining} of {data.aiAllowance.limit} AI generations remaining this week
          </p>
        )}
      </section>

      {/* Project-grouped monitoring view */}
      <section className="flex min-w-0 flex-col gap-4 px-4 pb-8 sm:px-6 sm:pb-10 lg:px-10">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="font-section-header text-section-header text-ink">Signals by Project</h3>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[16px] text-slate">
                search
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search headlines, keywords, projects…"
                className="w-full rounded-xl bg-white py-2.5 pl-9 pr-3 font-body-sm text-body-sm text-ink outline-none ring-1 ring-border placeholder:text-slate focus:ring-2 focus:ring-[#0B5FFF]/30 sm:w-72"
              />
            </div>
            <button
              type="button"
              onClick={() => setSortMode((m) => (m === 'relevance' ? 'recent' : 'relevance'))}
              className="flex shrink-0 items-center justify-center gap-1 rounded-xl bg-white px-3 py-2.5 font-label-caps text-[11px] text-slate ring-1 ring-border transition-colors hover:bg-surface-container-low"
            >
              <span className="material-symbols-outlined text-[16px]">sort</span>
              {sortMode === 'relevance' ? 'Most relevant' : 'Most recent'}
            </button>
          </div>
        </div>

        {loading && (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-white" />
            ))}
          </div>
        )}

        {!loading && data && data.signalFeed.length === 0 && (
          <div className="rounded-2xl border border-border bg-white p-7 font-body-sm text-body-sm text-slate">
            No matches yet — add projects, keywords, and feed sources to start seeing signals here.
          </div>
        )}

        {!loading && data && data.signalFeed.length > 0 && projectGroups.length === 0 && (
          <div className="rounded-2xl border border-border bg-white p-7 font-body-sm text-body-sm text-slate">
            No signals match your search — try clearing it.
          </div>
        )}

        {generateMessage && (
          <div className="rounded-xl bg-signal-blue-tint px-4 py-2.5 font-body-sm text-body-sm text-secondary">
            {generateMessage}
          </div>
        )}

        <div className="space-y-4">
          {projectGroups.map((group) => {
            const isExpanded = expandedProjects.has(group.projectId)
            return (
              <div
                key={group.projectId}
                className="overflow-hidden rounded-2xl border border-border bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)]"
              >
                <button
                  type="button"
                  onClick={() => toggleProject(group.projectId)}
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-surface-container-low/60 sm:px-7"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <PulseRing score={group.topScore} size={38} />
                    <div className="min-w-0">
                      <h4 className="truncate font-section-header text-[16px] text-ink sm:text-[17px]">
                        {group.projectName}
                      </h4>
                      <p className="mt-0.5 font-metadata text-metadata text-slate">
                        {group.signals.length} {group.signals.length === 1 ? 'signal' : 'signals'}
                        {group.newCount > 0 ? ` · ${group.newCount} new today` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    {group.opportunityCount > 0 && (
                      <span className="rounded-full bg-[#F0EEFF] px-2.5 py-1 font-label-caps text-[10px] tracking-wide text-[#6558D9]">
                        {group.opportunityCount} opportunity{group.opportunityCount > 1 ? 'ies' : ''}
                      </span>
                    )}
                    <span
                      className={`material-symbols-outlined text-[20px] text-slate transition-transform duration-200 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                    >
                      expand_more
                    </span>
                  </div>
                </button>

                {isExpanded && (
                  <div className="divide-y divide-border border-t border-border">
                    {group.signals.map((signal) => {
                      const opportunity = getOpportunity(signal)
                      const isSaved = savedMatchIds.has(signal.id)
                      const isSaving = savingId === signal.id
                      return (
                        <div key={signal.id} className="flex items-start gap-4 px-5 py-4 sm:px-7">
                          <PulseRing score={signal.relevance_score} size={32} />
                          <div className="min-w-0 flex-1">
                            <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="font-label-caps text-label-caps text-slate">
                                {signal.articles?.publication ?? 'Unknown source'}
                              </span>
                              <span className="text-[12px] text-slate">
                                • {timeAgo(signal.articles?.published_at ?? null)}
                              </span>
                              {opportunity && (
                                <span className="rounded-full bg-[#F0EEFF] px-2 py-0.5 font-label-caps text-[10px] tracking-wide text-[#6558D9]">
                                  High Relevance
                                </span>
                              )}
                            </div>
                            <h5 className="mb-1 font-section-header text-[14px] leading-snug text-ink sm:text-[15px]">
                              {signal.articles?.headline ?? '(untitled)'}
                            </h5>
                            <p className="mb-2 line-clamp-2 font-body-sm text-body-sm text-slate">
                              {signal.articles?.excerpt ?? ''}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              {signal.matched_keywords.slice(0, 4).map((kw) => (
                                <span key={kw} className="font-label-caps text-[10px] text-secondary">
                                  {kw}
                                </span>
                              ))}
                              {signal.articles?.original_url && (
                                <a
                                  href={signal.articles.original_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 font-metadata text-metadata text-secondary hover:underline"
                                >
                                  Open article
                                  <span className="material-symbols-outlined text-[13px]">open_in_new</span>
                                </a>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAddToLab(signal)}
                            disabled={isSaving || isSaved}
                            className="flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-2 font-body-sm text-[13px] font-semibold text-ink transition-colors hover:bg-surface-container-low disabled:opacity-60"
                          >
                            {isSaving ? (
                              <span className="material-symbols-outlined animate-spin text-[15px]">sync</span>
                            ) : (
                              <span
                                className={`material-symbols-outlined text-[15px] ${
                                  isSaved ? 'text-semantic-saved' : ''
                                }`}
                              >
                                {isSaved ? 'bookmark' : 'bookmark_border'}
                              </span>
                            )}
                            {isSaved ? 'Saved' : 'Add to Lab'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}