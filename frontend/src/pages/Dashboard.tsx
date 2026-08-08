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
type TimeBucket = 'Today' | 'This week' | 'Earlier'

// Pastel accent system — deliberately distinct from Creative Lab's ink/electric-blue
// workspace palette so the two screens read as different tools, not the same screen twice.
const ACCENT = '#7C8CE0' // periwinkle — primary interactive accent
const ACCENT_DEEP = '#6272CC' // hover/pressed state

const STAT_THEME = [
  { tile: 'bg-[#EAF0FD]', icon: 'text-[#5B84D6]', badge: 'bg-[#5B84D6]' }, // sky mist
  { tile: 'bg-[#F1ECFB]', icon: 'text-[#8E6FCE]', badge: 'bg-[#8E6FCE]' }, // lilac mist
  { tile: 'bg-[#FBEFEA]', icon: 'text-[#E0895F]', badge: 'bg-[#E0895F]' }, // peach mist
  { tile: 'bg-[#EAF7F0]', icon: 'text-[#4FA679]', badge: 'bg-[#4FA679]' }, // mint mist
]

function timeAgo(iso: string | null) {
  if (!iso) return 'Unknown time'
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function dayBucket(iso: string | null): TimeBucket {
  if (!iso) return 'Earlier'
  const diffDays = (Date.now() - new Date(iso).getTime()) / 86400000
  if (diffDays < 1) return 'Today'
  if (diffDays < 7) return 'This week'
  return 'Earlier'
}

function shortDayLabel(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short' })
}

function dateKey(iso: string) {
  return new Date(iso).toISOString().slice(0, 10)
}

function getOpportunity(match: SignalMatch) {
  return Array.isArray(match.opportunities) ? match.opportunities[0] : match.opportunities
}

/**
 * Bars = matches per day, built from the currently loaded signal sample
 * (top matches for the selected period — see /api/dashboard's 25-item cap),
 * not a full historical aggregate. Honest approximation, not invented data.
 */
function SignalVolumeChart({ feed }: { feed: SignalMatch[] }) {
  const days = useMemo(() => {
    const buckets = new Map<string, number>()
    const today = new Date()
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      buckets.set(d.toISOString().slice(0, 10), 0)
    }
    feed.forEach((s) => {
      if (!s.articles?.published_at) return
      const key = dateKey(s.articles.published_at)
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1)
    })
    return Array.from(buckets.entries()).map(([key, count]) => ({ key, count }))
  }, [feed])

  const max = Math.max(1, ...days.map((d) => d.count))

  return (
    <div className="flex h-full flex-col justify-between">
      <div className="flex flex-1 items-end justify-between gap-2 sm:gap-3">
        {days.map((d) => (
          <div key={d.key} className="flex flex-1 flex-col items-center gap-2">
            <div className="flex h-32 w-full items-end sm:h-36">
              <div
                className="w-full rounded-md bg-white/90 transition-all"
                style={{ height: `${Math.max(6, (d.count / max) * 100)}%` }}
                title={`${d.count} ${d.count === 1 ? 'match' : 'matches'}`}
              />
            </div>
            <span className="font-metadata text-[10px] text-white/40">{shortDayLabel(d.key)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * Relevance score of each loaded match, plotted in chronological order —
 * same honesty caveat as SignalVolumeChart above: reflects the loaded
 * sample, not a full-period aggregate.
 */
function RelevanceTrendChart({ feed }: { feed: SignalMatch[] }) {
  const points = useMemo(() => {
    return [...feed]
      .filter((s) => s.articles?.published_at)
      .sort((a, b) => new Date(a.articles!.published_at!).getTime() - new Date(b.articles!.published_at!).getTime())
      .map((s) => s.relevance_score)
  }, [feed])

  if (points.length < 2) {
    return (
      <div className="flex h-full items-center justify-center font-body-sm text-body-sm text-slate">
        Not enough signals yet to chart a trend.
      </div>
    )
  }

  const width = 100
  const height = 100
  const stepX = width / (points.length - 1)
  const coords = points.map((score, i) => ({ x: i * stepX, y: height - (score / 100) * height }))
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-32 w-full sm:h-36">
      <defs>
        <linearGradient id="relevance-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={ACCENT} stopOpacity="0.28" />
          <stop offset="100%" stopColor={ACCENT} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill="url(#relevance-fill)" />
      <path d={linePath} fill="none" stroke={ACCENT} strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}
function PulseRing({ score, size = 40 }: { score: number; size?: number }) {
  const stroke = 3.5
  const radius = (size - stroke * 2) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(Math.max(score, 0), 100)
  const offset = circumference * (1 - clamped / 100)
  const ring = clamped >= 80 ? '#7C8CE0' : clamped >= 50 ? '#8E6FCE' : '#E0895F'
  const track = clamped >= 80 ? '#EAF0FD' : clamped >= 50 ? '#F1ECFB' : '#FBEFEA'

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 text-ink">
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
  )
}

export default function Dashboard() {
  const { workspace } = useAuth()
  const navigate = useNavigate()
  const [data, setData] = useState<DashboardResponse | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [generateMessage, setGenerateMessage] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [savedMatchIds, setSavedMatchIds] = useState<Set<string>>(new Set())

  const [searchQuery, setSearchQuery] = useState('')
  const [projectFilter, setProjectFilter] = useState('all')
  const [sortMode, setSortMode] = useState<SortMode>('relevance')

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
        setSelectedId(res.signalFeed[0]?.id ?? null)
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

  const selected = data?.signalFeed.find((s) => s.id === selectedId) ?? data?.signalFeed[0] ?? null

  const projectOptions = useMemo(() => {
    if (!data) return []
    const names = new Set<string>()
    data.signalFeed.forEach((s) => {
      if (s.projects?.name) names.add(s.projects.name)
    })
    return Array.from(names)
  }, [data])

  const filteredFeed = useMemo(() => {
    if (!data) return []
    const query = searchQuery.trim().toLowerCase()

    const base = data.signalFeed.filter((s) => {
      if (projectFilter !== 'all' && s.projects?.name !== projectFilter) return false
      if (!query) return true
      const haystack = [
        s.articles?.headline ?? '',
        s.articles?.excerpt ?? '',
        ...s.matched_keywords,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(query)
    })

    return [...base].sort((a, b) => {
      if (sortMode === 'relevance') return b.relevance_score - a.relevance_score
      const aTime = a.articles?.published_at ? new Date(a.articles.published_at).getTime() : 0
      const bTime = b.articles?.published_at ? new Date(b.articles.published_at).getTime() : 0
      return bTime - aTime
    })
  }, [data, searchQuery, projectFilter, sortMode])

  const groupedFeed = useMemo(() => {
    const groups: Record<TimeBucket, SignalMatch[]> = { Today: [], 'This week': [], Earlier: [] }
    filteredFeed.forEach((s) => {
      groups[dayBucket(s.articles?.published_at ?? null)].push(s)
    })
    return groups
  }, [filteredFeed])

  const pulseSummary = data
    ? `${data.newStories} new ${data.newStories === 1 ? 'story matches' : 'stories match'} your keywords this week` +
      (data.prOpportunities > 0
        ? `, ${data.prOpportunities} ready to develop.`
        : ' — nothing at opportunity threshold yet.')
    : ''

  const handleDevelopDirection = () => {
    if (!selected) return
    const opportunity = getOpportunity(selected)
    if (!opportunity) {
      setGenerateMessage("This match hasn't crossed the opportunity threshold yet — nothing to develop.")
      return
    }
    navigate(`/creative-lab?projectId=${selected.project_id}&matchId=${selected.id}`)
  }

  const handleAddToLab = async () => {
    if (!selected || !workspace) return
    const opportunity = getOpportunity(selected)
    const itemType = opportunity ? 'opportunity' : 'story'
    const itemId = opportunity ? opportunity.id : selected.id

    if (savedMatchIds.has(selected.id)) return

    setSavingId(selected.id)
    setGenerateMessage(null)
    try {
      await api.post('/api/saved', {
        workspaceId: workspace.id,
        projectId: selected.project_id,
        itemType,
        originalRecordId: itemId,
        status: 'new',
      })
      setSavedMatchIds((prev) => new Set(prev).add(selected.id))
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

  // Grouped from the same loaded signal sample the feed below uses — a
  // "coverage" view of which projects are generating the most matches
  // right now, not a full historical project report.
  const topProjects = useMemo(() => {
    if (!data) return []
    const byProject = new Map<string, { name: string; count: number; scoreSum: number }>()
    data.signalFeed.forEach((s) => {
      const name = s.projects?.name ?? 'Unassigned'
      const entry = byProject.get(name) ?? { name, count: 0, scoreSum: 0 }
      entry.count += 1
      entry.scoreSum += s.relevance_score
      byProject.set(name, entry)
    })
    const rows = Array.from(byProject.values()).map((r) => ({
      name: r.name,
      count: r.count,
      avgScore: Math.round(r.scoreSum / r.count),
    }))
    const maxCount = Math.max(1, ...rows.map((r) => r.count))
    return rows
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
      .map((r) => ({ ...r, share: Math.round((r.count / maxCount) * 100) }))
  }, [data])

  const recentActivity = useMemo(() => {
    if (!data) return []
    return [...data.signalFeed]
      .filter((s) => s.articles?.published_at)
      .sort((a, b) => new Date(b.articles!.published_at!).getTime() - new Date(a.articles!.published_at!).getTime())
      .slice(0, 6)
  }, [data])

  return (
    <div className="min-h-full min-w-0 overflow-x-hidden pb-[max(1rem,env(safe-area-inset-bottom))]">
      {/* Dashboard Header Section */}
      <section className="px-4 pb-6 pt-6 sm:px-6 sm:pb-8 sm:pt-8 lg:px-10 lg:pt-10">
        <div className="mb-6 rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <h2 className="font-headline-lg text-[30px] leading-tight text-ink sm:text-headline-lg">Your PR Pulse</h2>
              <p className="mt-2 font-body-sm text-body-sm text-slate">{today}</p>
              {!loading && data && (
                <p className="mt-3 font-body-sm text-body-sm font-medium text-ink">{pulseSummary}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate('/projects?create=true')}
              className="flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 font-body-sm text-body-sm font-semibold text-white transition-colors sm:w-auto sm:shrink-0"
              style={{ backgroundColor: ACCENT }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = ACCENT_DEEP)}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = ACCENT)}
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              Create Project
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 rounded-xl bg-error/10 px-4 py-3 font-body-sm text-body-sm text-error">{error}</div>
        )}

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-surface-container-low" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {summaryStats.map((stat, index) => {
              const theme = STAT_THEME[index % STAT_THEME.length]
              return (
                <div
                  key={stat.label}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-5"
                >
                  <div className="min-w-0">
                    <p className="font-label-caps text-label-caps text-slate">{stat.label}</p>
                    <div className="mt-1.5 flex min-w-0 flex-wrap items-baseline gap-2">
                      <span className="font-[Geist] text-stat-number text-ink">{stat.value}</span>
                      {stat.badge && (
                        <span className={`rounded-full ${theme.badge} px-2 py-0.5 text-[10px] font-bold tracking-wide text-white`}>
                          {stat.badge}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${theme.tile}`}>
                    <span className={`material-symbols-outlined text-[20px] ${theme.icon}`}>{stat.icon}</span>
                  </span>
                </div>
              )
            })}
          </div>
        )}

        {data?.aiAllowance && (
          <p className="mt-4 font-metadata text-metadata text-slate">
            {data.aiAllowance.remaining} of {data.aiAllowance.limit} AI generations remaining this week
          </p>
        )}

        {/* Analytics row: signal volume (dark card) + relevance trend (light card) */}
        {!loading && data && data.signalFeed.length > 0 && (
          <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-12 sm:gap-6">
            <div className="rounded-2xl bg-ink p-5 sm:p-6 lg:col-span-5">
              <p className="font-section-header text-section-header text-white">Signal Volume</p>
              <p className="mt-1 font-metadata text-metadata text-white/40">Matches per day, last 7 days</p>
              <div className="mt-5">
                <SignalVolumeChart feed={data.signalFeed} />
              </div>
            </div>

            <div className="rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-6 lg:col-span-7">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="font-section-header text-section-header text-ink">Relevance Trend</p>
                  <p className="mt-1 font-metadata text-metadata text-slate">Score of each loaded match, in order</p>
                </div>
                <span className="flex items-center gap-1.5 font-metadata text-metadata text-slate">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ACCENT }} />
                  Relevance score
                </span>
              </div>
              <div className="mt-5">
                <RelevanceTrendChart feed={data.signalFeed} />
              </div>
            </div>
          </div>
        )}

        {/* Coverage row: top projects table + recent activity timeline */}
        {!loading && data && data.signalFeed.length > 0 && (
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12 sm:gap-6">
            <div className="rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-6 lg:col-span-7">
              <p className="font-section-header text-section-header text-ink">Top Projects</p>
              <p className="mt-1 font-metadata text-metadata text-slate">By share of matches in the loaded sample</p>
              <div className="mt-4 space-y-4">
                {topProjects.map((project) => (
                  <div key={project.name}>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate font-body-sm text-body-sm font-medium text-ink">
                        {project.name}
                      </span>
                      <span className="shrink-0 font-metadata text-metadata text-slate">
                        {project.count} {project.count === 1 ? 'match' : 'matches'} · {project.avgScore}% avg
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-low">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${project.share}%`, backgroundColor: ACCENT }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-6 lg:col-span-5">
              <p className="font-section-header text-section-header text-ink">Recent Activity</p>
              <p className="mt-1 font-metadata text-metadata text-slate">Latest matches, most recent first</p>
              <div className="mt-4 space-y-4">
                {recentActivity.map((signal) => {
                  const opportunity = getOpportunity(signal)
                  return (
                    <button
                      type="button"
                      key={signal.id}
                      onClick={() => setSelectedId(signal.id)}
                      className="flex w-full items-start gap-3 text-left"
                    >
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: opportunity ? '#E0895F' : ACCENT }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-body-sm text-body-sm font-medium text-ink">
                          {signal.articles?.headline ?? '(untitled)'}
                        </p>
                        <p className="font-metadata text-metadata text-slate">
                          {signal.projects?.name ?? 'Project'} · {timeAgo(signal.articles?.published_at ?? null)}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Main Monitoring View */}
      <section className="flex min-w-0 flex-col gap-6 px-4 pb-8 sm:px-6 sm:pb-10 lg:px-10 xl:h-[calc(100dvh-300px)] xl:min-h-[520px] xl:flex-row xl:gap-8 xl:overflow-hidden">
        {/* Left: Signal Feed */}
        <div className="flex min-h-0 w-full flex-col overflow-visible rounded-2xl bg-canvas ring-1 ring-border xl:w-7/12 xl:overflow-hidden">
          <div className="flex flex-col gap-3 px-4 py-4 sm:px-7 sm:py-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-section-header text-section-header text-ink">Signal Feed</h3>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setSortMode((m) => (m === 'relevance' ? 'recent' : 'relevance'))}
                  className="flex items-center gap-1 rounded-full px-3 py-1.5 font-label-caps text-[11px] text-slate transition-colors hover:bg-surface-container-low"
                >
                  <span className="material-symbols-outlined text-[16px]">sort</span>
                  {sortMode === 'relevance' ? 'Most relevant' : 'Most recent'}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[16px] text-slate">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search headlines, keywords…"
                  className="w-full rounded-full bg-surface-container-low py-2 pl-9 pr-3 font-body-sm text-body-sm text-ink placeholder:text-slate focus:outline-none focus:ring-2 focus:ring-[#7C8CE0]"
                />
              </div>
              {projectOptions.length > 1 && (
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="shrink-0 rounded-full bg-surface-container-low px-3 py-2 font-body-sm text-body-sm text-ink focus:outline-none focus:ring-2 focus:ring-[#7C8CE0]"
                >
                  <option value="all">All projects</option>
                  {projectOptions.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="custom-scrollbar xl:min-h-0 xl:flex-1 xl:overflow-y-auto xl:overscroll-contain">
            {loading && <div className="p-7 font-body-sm text-body-sm text-slate">Loading signals…</div>}

            {!loading && data?.signalFeed.length === 0 && (
              <div className="p-7 font-body-sm text-body-sm text-slate">
                No matches yet — add projects, keywords, and feed sources to start seeing signals here.
              </div>
            )}

            {!loading && (data?.signalFeed.length ?? 0) > 0 && filteredFeed.length === 0 && (
              <div className="p-7 font-body-sm text-body-sm text-slate">
                No signals match your search or filter — try clearing them.
              </div>
            )}

            {(['Today', 'This week', 'Earlier'] as TimeBucket[]).map((bucket) => {
              const items = groupedFeed[bucket]
              if (!items.length) return null
              return (
                <div key={bucket}>
                  <div className="sticky top-0 z-10 bg-canvas px-4 py-2 sm:px-7">
                    <p className="font-label-caps text-label-caps text-slate">{bucket}</p>
                  </div>
                  <div className="divide-y divide-border">
                    {items.map((signal) => {
                      const isActive = signal.id === selectedId
                      const opportunity = getOpportunity(signal)
                      return (
                        <button
                          type="button"
                          key={signal.id}
                          onClick={() => setSelectedId(signal.id)}
                          className={`relative flex w-full cursor-pointer items-start gap-4 px-4 py-5 text-left transition-colors sm:px-7 sm:py-6 ${
                            isActive ? 'bg-surface-container-low' : 'hover:bg-surface-container-low/60'
                          }`}
                        >
                          {isActive && (
                            <span className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: ACCENT }} />
                          )}
                          <PulseRing score={signal.relevance_score} size={36} />
                          <div className="min-w-0 flex-1">
                            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                              <span className="font-label-caps text-label-caps text-slate">
                                {signal.articles?.publication ?? signal.projects?.name ?? 'Unknown source'}
                              </span>
                              <span className="text-[12px] text-slate">
                                • {timeAgo(signal.articles?.published_at ?? null)}
                              </span>
                              {opportunity && (
                                <span className="rounded-full bg-[#FBEFEA] px-3 py-1 font-label-caps text-[10px] tracking-wide text-[#C15F35] sm:ml-auto">
                                  High Relevance
                                </span>
                              )}
                            </div>
                            <h4 className="mb-2 font-section-header text-[16px] leading-snug text-ink sm:text-[17px]">
                              {signal.articles?.headline ?? '(untitled)'}
                            </h4>
                            <p className="mb-4 line-clamp-3 font-body-sm text-body-sm text-slate sm:line-clamp-2">
                              {signal.articles?.excerpt ?? ''}
                            </p>
                            <div className="flex flex-wrap gap-x-3 gap-y-1">
                              {signal.matched_keywords.slice(0, 4).map((kw) => (
                                <span key={kw} className="py-1 font-label-caps text-[10px]" style={{ color: ACCENT }}>
                                  {kw}
                                </span>
                              ))}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Right: Signal Preview */}
        <div className="flex min-h-0 w-full flex-col overflow-visible xl:w-5/12 xl:overflow-hidden">
          <div className="flex shrink-0 items-center gap-2 px-1 pb-4">
            <span className="material-symbols-outlined text-[19px]" style={{ color: ACCENT }}>
              bolt
            </span>
            <h3 className="font-section-header text-section-header text-ink">Today's Top Signal</h3>
          </div>

          <div
            className="min-h-0 flex-1 space-y-6 overflow-visible rounded-2xl bg-surface-container-low p-4 sm:space-y-7 sm:p-7 custom-scrollbar xl:overflow-y-auto xl:overscroll-contain"
            style={{ borderLeft: `3px solid ${ACCENT}` }}
          >
            {!selected && !loading && (
              <p className="font-body-sm text-body-sm text-slate">Select a signal to see the details here.</p>
            )}

            {selected && (
              <>
                <header className="flex items-start justify-between gap-4">
                  <div>
                    <div className="mb-2 font-label-caps text-label-caps" style={{ color: ACCENT }}>
                      {selected.projects?.name ?? 'Project'}
                    </div>
                    <h2 className="text-[20px] font-bold leading-tight tracking-tight text-ink sm:text-[22px]">
                      {selected.articles?.headline}
                    </h2>
                  </div>
                  <PulseRing score={selected.relevance_score} size={48} />
                </header>

                <div className="space-y-6">
                  <section>
                    <h5 className="mb-2 font-label-caps text-label-caps text-slate">What happened</h5>
                    <p className="font-body-sm text-body-sm leading-relaxed text-ink">{selected.articles?.excerpt}</p>
                    {selected.articles?.original_url && (
                      <a
                        href={selected.articles.original_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 font-metadata text-metadata hover:underline"
                        style={{ color: ACCENT }}
                      >
                        Open original article
                        <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                      </a>
                    )}
                  </section>

                  <div className="rounded-xl bg-white/60 p-4 sm:p-5">
                    <div className="flex items-start gap-3">
                      <span className="material-symbols-outlined mt-0.5 shrink-0 text-[19px]" style={{ color: ACCENT }}>
                        auto_awesome
                      </span>
                      <div className="min-w-0">
                        <h6 className="mb-1 font-label-caps text-label-caps text-ink">Matched keywords</h6>
                        <p className="font-body-sm text-body-sm leading-relaxed text-slate">
                          {selected.matched_keywords.join(', ') || 'None'} — {selected.relevance_score}% relevance
                        </p>
                      </div>
                    </div>
                  </div>

                  {generateMessage && (
                    <p className="font-body-sm text-body-sm text-slate">{generateMessage}</p>
                  )}
                </div>

                <div className="flex flex-col gap-3 pt-4 sm:flex-row sm:pt-6">
                  <button
                    onClick={handleDevelopDirection}
                    className="flex w-full flex-1 items-center justify-center gap-2 rounded-full py-3 font-body-sm text-body-sm font-semibold text-white transition-colors sm:w-auto"
                    style={{ backgroundColor: ACCENT }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = ACCENT_DEEP)}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = ACCENT)}
                  >
                    Open in Creative Lab
                    <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                  </button>
                  <button
                    onClick={handleAddToLab}
                    disabled={savingId === selected.id || savedMatchIds.has(selected.id)}
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 font-body-sm sm:w-auto text-body-sm font-semibold ring-1 ring-border transition-colors hover:bg-surface-container-low disabled:opacity-60"
                  >
                    {savingId === selected.id && (
                      <span className="material-symbols-outlined animate-spin text-[16px]">sync</span>
                    )}
                    {savedMatchIds.has(selected.id) ? (
                      <>
                        <span className="material-symbols-outlined text-[16px] text-semantic-saved">bookmark</span>
                        Saved
                      </>
                    ) : (
                      'Add to Lab'
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    </div>
  )
}