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

// 3D-tile theme: each stat gets a saturated gradient chip with its own colored
// glow shadow, so the tiles read as raised, lacquered surfaces rather than flat
// tinted rectangles.
const STAT_THEME = [
  {
    tile: 'bg-gradient-to-br from-[#eef2ff] to-[#e0e7ff]',
    chip: 'bg-gradient-to-br from-[#8B9CF0] to-[#5B6FDE]',
    glow: 'shadow-[0_10px_25px_-8px_rgba(91,111,222,0.55)]',
    ring: 'hover:ring-[#8B9CF0]/40',
    badge: 'bg-[#5B6FDE]',
  }, // indigo
  {
    tile: 'bg-gradient-to-br from-[#f5f0fd] to-[#ece1fb]',
    chip: 'bg-gradient-to-br from-[#B79AEA] to-[#8E6FCE]',
    glow: 'shadow-[0_10px_25px_-8px_rgba(142,111,206,0.5)]',
    ring: 'hover:ring-[#B79AEA]/40',
    badge: 'bg-[#8E6FCE]',
  }, // violet
  {
    tile: 'bg-gradient-to-br from-[#fef1ea] to-[#fbe3d4]',
    chip: 'bg-gradient-to-br from-[#F0A578] to-[#E0895F]',
    glow: 'shadow-[0_10px_25px_-8px_rgba(224,137,95,0.5)]',
    ring: 'hover:ring-[#F0A578]/40',
    badge: 'bg-[#E0895F]',
  }, // peach
  {
    tile: 'bg-gradient-to-br from-[#eafaf1] to-[#dcf3e6]',
    chip: 'bg-gradient-to-br from-[#6FC496] to-[#4FA679]',
    glow: 'shadow-[0_10px_25px_-8px_rgba(79,166,121,0.5)]',
    ring: 'hover:ring-[#6FC496]/40',
    badge: 'bg-[#4FA679]',
  }, // mint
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

function getOpportunity(match: SignalMatch) {
  return Array.isArray(match.opportunities) ? match.opportunities[0] : match.opportunities
}

/** Small relevance-score ring — the page's one signature visual, tying back to "Pulse". */
function PulseRing({ score, size = 40 }: { score: number; size?: number }) {
  const stroke = 3.5
  const radius = (size - stroke * 2) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(Math.max(score, 0), 100)
  const offset = circumference * (1 - clamped / 100)
  const ring = clamped >= 80 ? '#7C8CE0' : clamped >= 50 ? '#8E6FCE' : '#E0895F'
  const track = clamped >= 80 ? '#EAF0FD' : clamped >= 50 ? '#F1ECFB' : '#FBEFEA'

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0 text-ink drop-shadow-sm">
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

  return (
    <div className="min-h-full min-w-0 overflow-x-hidden bg-[#f4f6fb] pb-[max(1rem,env(safe-area-inset-bottom))]">
      {/* Dashboard Header Section */}
      <section className="px-4 pb-6 pt-6 sm:px-6 sm:pb-8 sm:pt-8 lg:px-10 lg:pt-10">
        <div className="relative mb-6 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#5B6FDE] via-[#7C8CE0] to-[#8E6FCE] p-5 shadow-[0_25px_60px_-20px_rgba(91,111,222,0.55)] sm:p-8">
          {/* Ambient decorative orbs — pure visual, non-interactive */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-white/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-10 size-56 rounded-full bg-[#FBEFEA]/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-1/3 top-1/2 size-32 -translate-y-1/2 rounded-full bg-white/10 blur-2xl"
          />

          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
              <p className="mb-2 font-label-caps text-[11px] uppercase tracking-[0.2em] text-white/70">
                Workspace overview
              </p>
              <h2 className="font-headline-lg text-[30px] leading-tight text-white drop-shadow-sm sm:text-headline-lg">
                Your PR Pulse
              </h2>
              <p className="mt-2 font-body-sm text-body-sm text-white/80">{today}</p>
              {!loading && data && (
                <p className="mt-3 font-body-sm text-body-sm font-medium text-white">{pulseSummary}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => navigate('/projects?create=true')}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-6 py-3 font-body-sm text-body-sm font-semibold text-[#5B6FDE] shadow-[0_12px_25px_-8px_rgba(0,0,0,0.35)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_30px_-8px_rgba(0,0,0,0.4)] active:translate-y-0 sm:w-auto sm:shrink-0"
            >
              <span className="material-symbols-outlined text-[18px]">add</span>
              Create Project
            </button>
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
              <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/70" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {summaryStats.map((stat, index) => {
              const theme = STAT_THEME[index % STAT_THEME.length]
              return (
                <div
                  key={stat.label}
                  className={`group relative flex items-start gap-3 overflow-hidden rounded-2xl ${theme.tile} p-4 ring-1 ring-white/60 transition-all duration-300 hover:-translate-y-1 hover:ring-2 ${theme.ring} sm:p-5`}
                >
                  <span
                    className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${theme.chip} ${theme.glow} transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[-4deg]`}
                  >
                    <span className="material-symbols-outlined text-[19px] text-white">{stat.icon}</span>
                  </span>
                  <div className="min-w-0">
                    <div className="flex min-w-0 flex-wrap items-baseline gap-2">
                      <span className="font-[Geist] text-stat-number text-ink">{stat.value}</span>
                      {stat.badge && (
                        <span
                          className={`rounded-full ${theme.badge} px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-sm`}
                        >
                          {stat.badge}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-label-caps text-label-caps text-slate">{stat.label}</p>
                  </div>
                  {/* subtle glossy highlight for a lacquered, 3D surface feel */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-6 -top-6 size-20 rounded-full bg-white/40 blur-2xl"
                  />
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
      </section>

      {/* Main Monitoring View */}
      <section className="flex min-w-0 flex-col gap-6 px-4 pb-8 sm:px-6 sm:pb-10 lg:px-10 xl:h-[calc(100dvh-300px)] xl:min-h-[520px] xl:flex-row xl:gap-8 xl:overflow-hidden">
        {/* Left: Signal Feed */}
        <div className="flex min-h-0 w-full flex-col overflow-visible rounded-[24px] bg-white shadow-[0_18px_45px_-24px_rgba(30,41,59,0.25)] ring-1 ring-black/[0.04] xl:w-7/12 xl:overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-border/60 px-4 py-4 sm:px-7 sm:py-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className="flex size-8 items-center justify-center rounded-lg shadow-[0_8px_16px_-6px_rgba(124,140,224,0.6)]"
                  style={{ background: `linear-gradient(135deg, ${ACCENT}, ${ACCENT_DEEP})` }}
                >
                  <span className="material-symbols-outlined text-[16px] text-white">sensors</span>
                </span>
                <h3 className="font-section-header text-section-header text-ink">Signal Feed</h3>
              </div>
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
                  <div className="sticky top-0 z-10 bg-white/95 px-4 py-2 backdrop-blur sm:px-7">
                    <p className="font-label-caps text-label-caps text-slate">{bucket}</p>
                  </div>
                  <div className="divide-y divide-border/60">
                    {items.map((signal) => {
                      const isActive = signal.id === selectedId
                      const opportunity = getOpportunity(signal)
                      return (
                        <button
                          type="button"
                          key={signal.id}
                          onClick={() => setSelectedId(signal.id)}
                          className={`relative flex w-full cursor-pointer items-start gap-4 px-4 py-5 text-left transition-all duration-200 sm:px-7 sm:py-6 ${
                            isActive ? 'bg-gradient-to-r from-[#EAF0FD] to-transparent' : 'hover:bg-surface-container-low/60'
                          }`}
                        >
                          {isActive && (
                            <span
                              className="absolute inset-y-0 left-0 w-[3px] rounded-r-full"
                              style={{ backgroundColor: ACCENT, boxShadow: `0 0 12px ${ACCENT}` }}
                            />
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
                                <span className="rounded-full bg-gradient-to-r from-[#F0A578] to-[#E0895F] px-3 py-1 font-label-caps text-[10px] tracking-wide text-white shadow-[0_4px_10px_-3px_rgba(224,137,95,0.6)] sm:ml-auto">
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
                                <span
                                  key={kw}
                                  className="rounded-full bg-[#EAF0FD] px-2.5 py-1 font-label-caps text-[10px]"
                                  style={{ color: ACCENT_DEEP }}
                                >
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
            <span
              className="flex size-8 items-center justify-center rounded-lg shadow-[0_8px_16px_-6px_rgba(224,137,95,0.6)]"
              style={{ background: 'linear-gradient(135deg, #F0A578, #E0895F)' }}
            >
              <span className="material-symbols-outlined text-[16px] text-white">bolt</span>
            </span>
            <h3 className="font-section-header text-section-header text-ink">Today's Top Signal</h3>
          </div>

          <div
            className="relative min-h-0 flex-1 space-y-6 overflow-visible rounded-[24px] bg-gradient-to-br from-white to-[#F7F8FC] p-4 shadow-[0_18px_45px_-24px_rgba(30,41,59,0.3)] ring-1 ring-black/[0.04] custom-scrollbar sm:space-y-7 sm:p-7 xl:overflow-y-auto xl:overscroll-contain"
            style={{ borderLeft: `3px solid ${ACCENT}` }}
          >
            {!selected && !loading && (
              <p className="font-body-sm text-body-sm text-slate">Select a signal to see the details here.</p>
            )}

            {selected && (
              <>
                <header className="flex items-start justify-between gap-4">
                  <div>
                    <div
                      className="mb-2 inline-block rounded-full bg-[#EAF0FD] px-2.5 py-1 font-label-caps text-label-caps"
                      style={{ color: ACCENT_DEEP }}
                    >
                      {selected.projects?.name ?? 'Project'}
                    </div>
                    <h2 className="text-[20px] font-bold leading-tight tracking-tight text-ink sm:text-[22px]">
                      {selected.articles?.headline}
                    </h2>
                  </div>
                  <div className="shrink-0 rounded-full bg-white p-1 shadow-[0_8px_20px_-8px_rgba(0,0,0,0.25)]">
                    <PulseRing score={selected.relevance_score} size={48} />
                  </div>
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

                  <div className="rounded-2xl bg-white p-4 shadow-[0_10px_25px_-15px_rgba(30,41,59,0.4)] ring-1 ring-black/[0.03] sm:p-5">
                    <div className="flex items-start gap-3">
                      <span
                        className="flex size-9 shrink-0 items-center justify-center rounded-full shadow-[0_6px_14px_-4px_rgba(124,140,224,0.6)]"
                        style={{ background: `linear-gradient(135deg, ${ACCENT}, #8E6FCE)` }}
                      >
                        <span className="material-symbols-outlined text-[16px] text-white">auto_awesome</span>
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
                    className="flex w-full flex-1 items-center justify-center gap-2 rounded-full py-3 font-body-sm text-body-sm font-semibold text-white shadow-[0_12px_25px_-8px_rgba(124,140,224,0.65)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_30px_-8px_rgba(124,140,224,0.75)] active:translate-y-0 sm:w-auto"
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
                    className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-5 py-3 font-body-sm text-body-sm font-semibold shadow-[0_8px_20px_-10px_rgba(30,41,59,0.35)] ring-1 ring-border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_24px_-10px_rgba(30,41,59,0.4)] active:translate-y-0 disabled:opacity-60 disabled:hover:translate-y-0 sm:w-auto"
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