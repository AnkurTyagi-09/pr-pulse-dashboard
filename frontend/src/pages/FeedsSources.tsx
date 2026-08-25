import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '../contexts/AuthContext'
import { api, ApiError } from '../lib/api'

type ValidationState = 'idle' | 'checking' | 'valid' | 'invalid'
type FeedStatus = 'active' | 'paused' | 'error'

type Project = {
  id: string
  name: string
  monitoring_status?: string
}

type ProjectSourceLink = {
  project_id?: string
  projects?: { id?: string; name?: string } | null
}

type FeedSource = {
  id: string
  workspace_id?: string
  url: string
  title: string | null
  category: string | null
  sync_frequency_minutes: number
  status: FeedStatus
  last_fetched_at: string | null
  last_success_at: string | null
  consecutive_failures: number
  project_count?: number
  projectsActive?: number
  project_sources?: ProjectSourceLink[]
}

type FeedListResponse = {
  feeds?: FeedSource[]
  sources?: FeedSource[]
  data?: FeedSource[]
}

type FeedCreateResponse = Partial<FeedSource> & {
  feed?: FeedSource
  source?: FeedSource
  data?: FeedSource
  syncResult?: {
    status: 'success' | 'failed'
    itemsFound: number
    newItems: number
  } | null
}

type ValidationResponse = {
  valid?: boolean
  feedUrl?: string | null
  title?: string | null
  feedTitle?: string | null
  error?: string
}

const categories = ['Technology', 'Finance', 'General News', 'Political', 'Marketing', 'Business']

const frequencyOptions = [
  { label: 'Every 15 mins', value: 15 },
  { label: 'Every 30 mins', value: 30 },
  { label: 'Hourly', value: 60 },
  { label: 'Every 3 hours', value: 180 },
]


type SuggestedFeedStatus = 'recommended' | 'retry'

type SuggestedFeed = {
  title: string
  url: string
  category: string
  region: 'India' | 'International' | 'UK'
  status: SuggestedFeedStatus
}

const suggestedFeeds: SuggestedFeed[] = [
  // India — recommended
  { title: 'BBC News India', url: 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml', category: 'General News', region: 'India', status: 'recommended' },
  { title: 'The Guardian India', url: 'https://www.theguardian.com/world/india/rss', category: 'General News', region: 'India', status: 'recommended' },
  { title: 'SEBI', url: 'https://www.sebi.gov.in/sebirss.xml', category: 'Finance', region: 'India', status: 'recommended' },
  { title: 'Times of India', url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms', category: 'General News', region: 'India', status: 'recommended' },
  { title: 'NDTV', url: 'https://feeds.feedburner.com/ndtvnews-top-stories', category: 'General News', region: 'India', status: 'recommended' },
  { title: 'India Today', url: 'https://www.indiatoday.in/rss/home', category: 'General News', region: 'India', status: 'recommended' },
  { title: 'Business Standard', url: 'https://www.business-standard.com/rss/home_page_top_stories.rss', category: 'Business', region: 'India', status: 'recommended' },
  { title: 'Free Press Journal', url: 'https://www.freepressjournal.in/stories.rss', category: 'General News', region: 'India', status: 'recommended' },
  { title: 'Moneycontrol', url: 'http://www.moneycontrol.com/rss/latestnews.xml', category: 'Finance', region: 'India', status: 'recommended' },
  { title: 'Economic Times', url: 'https://economictimes.indiatimes.com/rssfeedsdefault.cms', category: 'Business', region: 'India', status: 'recommended' },
  { title: 'Scroll.in', url: 'http://feeds.feedburner.com/ScrollinArticles.rss', category: 'General News', region: 'India', status: 'recommended' },
  { title: 'TechGenyz', url: 'http://feeds.feedburner.com/techgenyz', category: 'Technology', region: 'India', status: 'recommended' },
  { title: 'OpIndia', url: 'https://feeds.feedburner.com/opindia', category: 'Political', region: 'India', status: 'recommended' },
  { title: 'Swarajya', url: 'https://prod-qt-images.s3.amazonaws.com/production/swarajya/feed.xml', category: 'Political', region: 'India', status: 'recommended' },
  { title: 'Amar Ujala', url: 'https://www.amarujala.com/rss/breaking-news.xml', category: 'General News', region: 'India', status: 'recommended' },

  // International / US — recommended
  { title: 'HuffPost World', url: 'https://www.huffpost.com/section/world-news/feed', category: 'General News', region: 'International', status: 'recommended' },
  { title: 'The New York Times', url: 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', category: 'General News', region: 'International', status: 'recommended' },
  { title: 'Fox News', url: 'http://feeds.foxnews.com/foxnews/latest', category: 'General News', region: 'International', status: 'recommended' },
  { title: 'The Washington Post', url: 'http://feeds.washingtonpost.com/rss/world', category: 'General News', region: 'International', status: 'recommended' },
  { title: 'WSJ World News', url: 'https://feeds.a.dj.com/rss/RSSWorldNews.xml', category: 'Business', region: 'International', status: 'recommended' },
  { title: 'Los Angeles Times', url: 'https://www.latimes.com/world-nation/rss2.0.xml', category: 'General News', region: 'International', status: 'recommended' },
  { title: 'CNBC', url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html', category: 'Finance', region: 'International', status: 'recommended' },

  // UK — recommended
  { title: 'BBC News', url: 'https://feeds.bbci.co.uk/news/rss.xml', category: 'General News', region: 'UK', status: 'recommended' },
  { title: 'The Guardian World', url: 'https://www.theguardian.com/world/rss', category: 'General News', region: 'UK', status: 'recommended' },
  { title: 'Daily Mail', url: 'https://www.dailymail.co.uk/home/index.rss', category: 'General News', region: 'UK', status: 'recommended' },
  { title: 'The Independent UK', url: 'https://www.independent.co.uk/news/uk/rss', category: 'General News', region: 'UK', status: 'recommended' },
  { title: 'Daily Express', url: 'https://feeds.feedburner.com/daily-express-news-showbiz', category: 'General News', region: 'UK', status: 'recommended' },

  // Feeds worth trying — these can be blocked, rate-limited, or temporarily unavailable.
  { title: 'The Hindu', url: 'https://www.thehindu.com/feeder/default.rss', category: 'General News', region: 'India', status: 'retry' },
  { title: 'News18 World', url: 'https://www.news18.com/rss/world.xml', category: 'General News', region: 'India', status: 'retry' },
  { title: 'DNA India', url: 'https://www.dnaindia.com/feeds/india.xml', category: 'General News', region: 'India', status: 'retry' },
  { title: 'Firstpost India', url: 'https://www.firstpost.com/rss/india.xml', category: 'General News', region: 'India', status: 'retry' },
  { title: 'Deccan Chronicle', url: 'https://www.deccanchronicle.com/rss_feed/', category: 'General News', region: 'India', status: 'retry' },
  { title: 'OneIndia', url: 'https://www.oneindia.com/rss/news-fb.xml', category: 'General News', region: 'India', status: 'retry' },
  { title: 'The Hindu BusinessLine', url: 'https://www.thehindubusinessline.com/feeder/default.rss', category: 'Business', region: 'India', status: 'retry' },
  { title: 'Patrika India', url: 'http://api.patrika.com/rss/india-news', category: 'General News', region: 'India', status: 'retry' },
  { title: 'Jansatta', url: 'https://www.jansatta.com/feed/', category: 'General News', region: 'India', status: 'retry' },
  { title: 'Live Hindustan', url: 'https://feed.livehindustan.com/rss/3127', category: 'General News', region: 'India', status: 'retry' },
  { title: 'Dainik Bhaskar', url: 'https://www.bhaskar.com/rss-feed/1061/', category: 'General News', region: 'India', status: 'retry' },
  { title: 'Divya Bhaskar', url: 'https://www.divyabhaskar.co.in/rss-feed/1037/', category: 'General News', region: 'India', status: 'retry' },
  { title: 'CNN', url: 'http://rss.cnn.com/rss/edition.rss', category: 'General News', region: 'International', status: 'retry' },
  { title: 'Yahoo News', url: 'https://news.yahoo.com/rss/mostviewed', category: 'General News', region: 'International', status: 'retry' },
  { title: 'Politico Playbook', url: 'https://rss.politico.com/playbook.xml', category: 'Political', region: 'International', status: 'retry' },
  { title: 'Daily Express — direct feed', url: 'https://www.express.co.uk/rss/', category: 'General News', region: 'UK', status: 'retry' },
]

function readFeeds(response: FeedListResponse | FeedSource[]): FeedSource[] {
  if (Array.isArray(response)) return response
  return response.feeds ?? response.sources ?? response.data ?? []
}

function readCreatedFeed(response: FeedCreateResponse): FeedSource | null {
  return response.feed ?? response.source ?? response.data ?? (response.id ? (response as FeedSource) : null)
}

function projectCount(source: FeedSource) {
  if (typeof source.project_count === 'number') return source.project_count
  if (typeof source.projectsActive === 'number') return source.projectsActive
  if (Array.isArray(source.project_sources)) return source.project_sources.length
  return 0
}

/** Compact ring for Sync Health. */
function HealthRing({ percent, size = 56 }: { percent: number; size?: number }) {
  const stroke = 4.5
  const radius = (size - stroke * 2) / 2
  const circumference = 2 * Math.PI * radius
  const clamped = Math.min(Math.max(percent, 0), 100)
  const offset = circumference * (1 - clamped / 100)

  const ring = clamped >= 80 ? '#138A62' : clamped >= 50 ? '#B7791F' : '#C24141'

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0">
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
        style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      />
    </svg>
  )
}

function formatLastSync(iso: string | null) {
  if (!iso) return 'Not synced yet'

  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min ago`

  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  return `${Math.round(hours / 24)}d ago`
}

export default function FeedsSources() {
  const { workspace } = useAuth()

  const [sources, setSources] = useState<FeedSource[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [modalOpen, setModalOpen] = useState(false)

  const [sourceMode, setSourceMode] = useState<'suggested' | 'custom'>('suggested')
  const [suggestedSearch, setSuggestedSearch] = useState('')
  const [feedUrl, setFeedUrl] = useState('')
  const [feedTitle, setFeedTitle] = useState('')
  const [category, setCategory] = useState('Technology')
  const [syncFrequencyMinutes, setSyncFrequencyMinutes] = useState(60)
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([])

  const [validation, setValidation] = useState<ValidationState>('idle')
  const [validationError, setValidationError] = useState<string | null>(null)
  const [discoveredFeedUrl, setDiscoveredFeedUrl] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [syncingId, setSyncingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const loadData = async () => {
    if (!workspace) return

    setLoading(true)
    setError(null)

    try {
      const [feedResponse, projectResponse] = await Promise.all([
        api.get<FeedListResponse | FeedSource[]>(`/api/feeds?workspaceId=${workspace.id}`),
        api.get<{ projects: Project[] }>(`/api/projects?workspaceId=${workspace.id}`),
      ])

      setSources(readFeeds(feedResponse))
      setProjects(projectResponse.projects ?? [])
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load feeds and projects.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.id])

  /** Validate RSS URL. */
  useEffect(() => {
    if (!modalOpen || feedUrl.trim().length < 8) {
      setValidation('idle')
      setValidationError(null)
      setDiscoveredFeedUrl(null)
      return
    }

    const timer = window.setTimeout(async () => {
      setValidation('checking')
      setValidationError(null)
      setDiscoveredFeedUrl(null)

      try {
        const response = await api.post<ValidationResponse>('/api/feeds/validate', {
          url: feedUrl.trim(),
        })

        if (response.valid === false) {
          setValidation('invalid')
          setValidationError(response.error ?? 'No valid RSS or Atom feed was detected.')
          return
        }

        setValidation('valid')

        // The backend can auto-discover a site's feed from a plain website
        // URL (e.g. https://economictimes.indiatimes.com/) — surface that
        // resolved feed URL so the user knows what's actually being saved.
        if (response.feedUrl && response.feedUrl !== feedUrl.trim()) {
          setDiscoveredFeedUrl(response.feedUrl)
        }

        const detectedTitle = response.title ?? response.feedTitle
        if (detectedTitle && !feedTitle.trim()) {
          setFeedTitle(detectedTitle)
        }
      } catch (err) {
        setValidation('invalid')
        setValidationError(err instanceof ApiError ? err.message : 'The feed could not be validated.')
      }
    }, 600)

    return () => window.clearTimeout(timer)
  }, [feedUrl, modalOpen, feedTitle])

  const filteredSuggestedFeeds = useMemo(() => {
    const query = suggestedSearch.trim().toLowerCase()
    if (!query) return suggestedFeeds

    return suggestedFeeds.filter((feed) =>
      [feed.title, feed.category, feed.region, feed.url].some((value) =>
        value.toLowerCase().includes(query),
      ),
    )
  }, [suggestedSearch])

  const selectSuggestedFeed = (feed: SuggestedFeed) => {
    setFeedUrl(feed.url)
    setFeedTitle(feed.title)
    setCategory(feed.category)
    setValidation('idle')
    setValidationError(null)
    setDiscoveredFeedUrl(null)
  }

  const filteredSources = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    if (!query) return sources

    return sources.filter((source) => {
      return (
        (source.title ?? '').toLowerCase().includes(query) ||
        source.url.toLowerCase().includes(query) ||
        (source.category ?? '').toLowerCase().includes(query)
      )
    })
  }, [sources, searchTerm])

  const activeFeeds = sources.filter((source) => source.status === 'active').length
  const categoryCount = new Set(sources.map((source) => source.category).filter(Boolean)).size
  const healthyFeeds = sources.filter((source) => source.status === 'active' && source.consecutive_failures === 0).length
  const syncHealth = sources.length === 0 ? 0 : Math.round((healthyFeeds / sources.length) * 100)

  const openModal = () => {
    setError(null)
    setSuccess(null)
    setSourceMode('suggested')
    setSuggestedSearch('')
    setModalOpen(true)

    const activeProjects = projects.filter((project) => project.monitoring_status !== 'archived')
    setSelectedProjectIds(activeProjects.length === 1 ? [activeProjects[0].id] : [])
  }

  const closeModal = (force = false) => {
    if (saving && !force) return

    setModalOpen(false)
    setSourceMode('suggested')
    setSuggestedSearch('')
    setFeedUrl('')
    setFeedTitle('')
    setCategory('Technology')
    setSyncFrequencyMinutes(60)
    setSelectedProjectIds([])
    setValidation('idle')
    setValidationError(null)
    setDiscoveredFeedUrl(null)
  }

  const toggleProject = (projectId: string) => {
    setSelectedProjectIds((current) =>
      current.includes(projectId) ? current.filter((id) => id !== projectId) : [...current, projectId],
    )
  }

  /** Backend logic unchanged. */
  const handleConnectSource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!workspace || validation !== 'valid' || selectedProjectIds.length === 0) return

    setSaving(true)
    setError(null)
    setSuccess(null)

    let createdFeed: FeedSource | null = null

    try {
      const response = await api.post<FeedCreateResponse>('/api/feeds', {
        workspaceId: workspace.id,
        url: feedUrl.trim(),
        title: feedTitle.trim() || undefined,
        category,
        syncFrequencyMinutes,
        sync_frequency_minutes: syncFrequencyMinutes,
      })

      createdFeed = readCreatedFeed(response)

      if (!createdFeed?.id) {
        throw new Error('The feed was created but the backend did not return its ID.')
      }

      try {
        await Promise.all(
          selectedProjectIds.map((projectId) =>
            api.post(`/api/projects/${projectId}/sources`, {
              feedSourceId: createdFeed!.id,
              sourceId: createdFeed!.id,
            }),
          ),
        )
      } catch (linkError) {
        // Avoid orphan feed.
        await api.delete(`/api/feeds/${createdFeed.id}`).catch(() => undefined)
        throw linkError
      }

      const projectWord = selectedProjectIds.length === 1 ? 'project' : 'projects'
      const syncNote =
        response.syncResult?.status === 'success'
          ? ` It synced immediately — ${response.syncResult.newItems} new ${
              response.syncResult.newItems === 1 ? 'story' : 'stories'
            } collected.`
          : response.syncResult?.status === 'failed'
            ? ' The initial sync failed — it will retry automatically.'
            : ''

      setSuccess(`Source connected to ${selectedProjectIds.length} ${projectWord}.${syncNote}`)
      closeModal(true)
      await loadData()
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Failed to connect the source.',
      )
    } finally {
      setSaving(false)
    }
  }

  const handleSyncNow = async (source: FeedSource) => {
    setSyncingId(source.id)
    setError(null)
    setSuccess(null)

    try {
      const result = await api.post<{
        syncResult: { status: 'success' | 'failed'; itemsFound: number; newItems: number }
      }>(`/api/feeds/${source.id}/sync`)

      if (result.syncResult.status === 'success') {
        setSuccess(
          `Synced "${source.title || source.url}" — ${result.syncResult.newItems} new ${
            result.syncResult.newItems === 1 ? 'story' : 'stories'
          } found.`,
        )
      } else {
        setError(`Sync failed for "${source.title || source.url}". It will retry automatically.`)
      }

      await loadData()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to sync this source.')
    } finally {
      setSyncingId(null)
    }
  }

  const toggleActive = async (source: FeedSource) => {
    const nextStatus: FeedStatus = source.status === 'active' ? 'paused' : 'active'

    setError(null)
    setSources((current) => current.map((item) => (item.id === source.id ? { ...item, status: nextStatus } : item)))

    try {
      await api.patch(`/api/feeds/${source.id}`, { status: nextStatus })
    } catch (err) {
      setSources((current) => current.map((item) => (item.id === source.id ? source : item)))
      setError(err instanceof ApiError ? err.message : 'Failed to update source status.')
    }
  }

  const handleDelete = async (source: FeedSource) => {
    const label = source.title || source.url

    if (!window.confirm(`Remove "${label}"? This deletes the feed and its collected stories for every project using it.`)) {
      return
    }

    setDeletingId(source.id)
    setError(null)
    setSuccess(null)

    const previousSources = sources
    setSources((current) => current.filter((item) => item.id !== source.id))

    try {
      await api.delete(`/api/feeds/${source.id}`)
      setSuccess(`Removed "${label}".`)
    } catch (err) {
      setSources(previousSources)
      setError(err instanceof ApiError ? err.message : 'Failed to remove this source.')
    } finally {
      setDeletingId(null)
    }
  }

  const validationMessage = {
    idle: { text: 'Paste an RSS/Atom feed URL, or just a website URL — we\'ll find its feed.', color: 'text-slate' },
    checking: { text: 'Checking the feed with the backend…', color: 'text-slate' },
    valid: {
      text: discoveredFeedUrl ? `Feed found: ${discoveredFeedUrl}` : 'Valid feed detected.',
      color: 'text-semantic-saved',
    },
    invalid: { text: validationError ?? 'No valid feed detected.', color: 'text-error' },
  }[validation]

  return (
    <div className="min-h-full min-w-0 overflow-x-hidden pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-[1400px] space-y-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        {/* PAGE HEADER */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-headline-lg text-[28px] leading-tight text-ink sm:text-headline-lg">Feeds & Sources</h2>
            <p className="mt-2 font-body-sm text-body-sm text-slate">
              Add an RSS source and connect it to one or more monitoring projects.
            </p>
          </div>

          <button
            type="button"
            onClick={openModal}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-ink px-5 py-2.5 font-metadata text-metadata font-semibold text-white transition-colors hover:bg-[#0B5FFF] sm:w-auto"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            Add Source
          </button>
        </div>

        {/* FEEDBACK */}
        {error && (
          <div className="rounded-xl bg-error/10 px-4 py-3 font-body-sm text-body-sm text-error">{error}</div>
        )}
        {success && (
          <div className="rounded-xl bg-semantic-saved/10 px-4 py-3 font-body-sm text-body-sm text-semantic-saved">
            {success}
          </div>
        )}

        {/* STATS */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="group relative overflow-hidden rounded-2xl bg-canvas p-7 ring-1 ring-border transition-all duration-200 ease-out hover:-translate-y-[3px] hover:shadow-[0_16px_32px_-14px_rgba(6,27,58,0.16)] motion-reduce:transform-none">
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] scale-x-0 bg-[#0B5FFF] transition-transform duration-200 ease-out group-hover:scale-x-100"
            />
            <p className="mb-2 font-label-caps text-label-caps text-slate">Active Feeds</p>
            <h3 className="font-headline-lg text-headline-lg text-ink">{activeFeeds}</h3>
            <p className="mt-4 font-metadata text-metadata text-slate">{sources.length} total sources</p>
          </div>

          <div className="group relative overflow-hidden rounded-2xl bg-canvas p-7 ring-1 ring-border transition-all duration-200 ease-out hover:-translate-y-[3px] hover:shadow-[0_16px_32px_-14px_rgba(6,27,58,0.16)] motion-reduce:transform-none">
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] scale-x-0 bg-[#0B5FFF] transition-transform duration-200 ease-out group-hover:scale-x-100"
            />
            <p className="mb-2 font-label-caps text-label-caps text-slate">Categories</p>
            <h3 className="font-headline-lg text-headline-lg text-ink">{categoryCount}</h3>
            <p className="mt-4 font-metadata text-metadata text-slate">Across your connected feeds</p>
          </div>

          <div className="group relative overflow-hidden rounded-2xl bg-canvas p-7 ring-1 ring-border transition-all duration-200 ease-out hover:-translate-y-[3px] hover:shadow-[0_16px_32px_-14px_rgba(6,27,58,0.16)] motion-reduce:transform-none">
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] scale-x-0 bg-[#0B5FFF] transition-transform duration-200 ease-out group-hover:scale-x-100"
            />
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="mb-2 font-label-caps text-label-caps text-slate">Sync Health</p>
                <h3 className="font-headline-lg text-headline-lg text-ink">{syncHealth}%</h3>
                <p className="mt-4 font-metadata text-metadata text-slate">
                  {sources.filter((source) => source.status === 'error').length} feeds need attention
                </p>
              </div>
              <HealthRing percent={syncHealth} />
            </div>
          </div>
        </div>

        {/* SOURCES TABLE */}
        <section className="overflow-hidden rounded-2xl bg-canvas ring-1 ring-border">
          <div className="flex flex-col gap-4 border-b border-border px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <h3 className="font-section-header text-section-header text-ink">Connected Sources</h3>
            <div className="relative w-full sm:w-72">
              <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-slate">
                search
              </span>
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="w-full rounded-full bg-surface-container-low py-2.5 pl-10 pr-4 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                placeholder="Search sources..."
                type="text"
              />
            </div>
          </div>

          {loading ? (
            <div className="space-y-3 p-6">
              {[0, 1, 2].map((item) => (
                <div key={item} className="h-16 animate-pulse rounded-xl bg-surface-container-low" />
              ))}
            </div>
          ) : filteredSources.length === 0 ? (
            <div className="p-10 text-center font-body-sm text-body-sm text-slate">
              {sources.length === 0 ? 'No sources yet. Add one to begin monitoring.' : 'No sources match your search.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-left">
                <thead className="sticky top-0 z-10 bg-canvas/95 backdrop-blur-md">
                  <tr className="font-label-caps text-[10px] text-slate">
                    <th className="px-7 py-4 font-semibold">Source</th>
                    <th className="px-7 py-4 font-semibold">Category</th>
                    <th className="px-7 py-4 font-semibold">Projects</th>
                    <th className="px-7 py-4 font-semibold">Last Sync</th>
                    <th className="px-7 py-4 font-semibold">Health</th>
                    <th className="px-7 py-4 font-semibold">Status</th>
                    <th className="px-7 py-4 text-right font-semibold">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-border">
                  {filteredSources.map((source) => (
                    <tr key={source.id} className="transition-colors hover:bg-[#0B5FFF]/[0.04]">
                      <td className="px-7 py-4">
                        <div className="flex max-w-md flex-col">
                          <span className="font-body-sm text-body-sm font-semibold text-ink">
                            {source.title || 'Untitled RSS feed'}
                          </span>
                          <span className="truncate font-metadata text-metadata text-slate">{source.url}</span>
                        </div>
                      </td>

                      <td className="px-7 py-4">
                        <span className="rounded-full bg-surface-container-low px-2.5 py-1 font-metadata text-metadata text-ink">
                          {source.category || 'Uncategorised'}
                        </span>
                      </td>

                      <td className="px-7 py-4 font-body-sm text-body-sm text-slate">{projectCount(source)}</td>

                      <td className="px-7 py-4 font-metadata text-metadata text-slate">
                        {formatLastSync(source.last_success_at ?? source.last_fetched_at)}
                      </td>

                      <td className="px-7 py-4">
                        {source.status === 'error' || source.consecutive_failures > 0 ? (
                          <span className="inline-flex items-center gap-1.5 font-metadata text-metadata text-error">
                            <span className="material-symbols-outlined text-[16px]">warning</span>
                            Needs attention
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 font-metadata text-metadata text-semantic-saved">
                            <span className="h-2 w-2 rounded-full bg-semantic-saved" />
                            Healthy
                          </span>
                        )}
                      </td>

                      <td className="px-7 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={`Sync ${source.title || source.url} now`}
                            title="Sync now"
                            disabled={syncingId === source.id}
                            onClick={() => void handleSyncNow(source)}
                            className="rounded-full p-1.5 text-slate transition-colors hover:bg-surface-container-low hover:text-[#0B5FFF] disabled:opacity-50"
                          >
                            <span
                              className={`material-symbols-outlined text-[18px] ${
                                syncingId === source.id ? 'animate-spin' : ''
                              }`}
                            >
                              sync
                            </span>
                          </button>

                          <button
                            type="button"
                            aria-label={source.status === 'active' ? 'Pause source' : 'Activate source'}
                            onClick={() => void toggleActive(source)}
                            className={`relative h-5 w-9 rounded-full transition-colors ${
                              source.status === 'active' ? 'bg-[#0B5FFF]' : 'bg-border'
                            }`}
                          >
                            <span
                              className={`absolute left-[2px] top-[2px] h-4 w-4 rounded-full bg-white transition-transform ${
                                source.status === 'active' ? 'translate-x-4' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </td>

                      <td className="px-7 py-4 text-right">
                        <button
                          type="button"
                          aria-label={`Delete ${source.title || source.url}`}
                          title="Delete source"
                          disabled={deletingId === source.id}
                          onClick={() => void handleDelete(source)}
                          className="rounded-full p-1.5 text-slate transition-colors hover:bg-error/10 hover:text-error disabled:opacity-50"
                        >
                          <span
                            className={`material-symbols-outlined text-[18px] ${
                              deletingId === source.id ? 'animate-spin' : ''
                            }`}
                          >
                            {deletingId === source.id ? 'sync' : 'delete'}
                          </span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* ADD SOURCE MODAL — frontend layout fix only. Rendered via portal
          directly into document.body so it can never end up trapped inside
          a lower stacking context created by an ancestor (e.g. a transformed
          or filtered wrapper elsewhere on the page) — that was hiding the
          close button behind TopNav despite a higher z-index. */}
      {modalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-ink/50 px-3 py-[max(1.5rem,env(safe-area-inset-top))] backdrop-blur-sm sm:p-4"
            onClick={(event) => event.target === event.currentTarget && closeModal()}
          >
          <form
            onSubmit={handleConnectSource}
            className="my-auto flex max-h-[calc(100dvh-3rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-surface shadow-2xl"
          >
            {/* FIXED HEADER */}
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border p-4 sm:p-6">
              <div className="min-w-0">
                <h3 className="font-section-header text-section-header text-ink">Add New RSS Source</h3>
                <p className="mt-1 font-metadata text-metadata text-slate">
                  The selected project links are created automatically.
                </p>
              </div>

              <button
                type="button"
                onClick={() => closeModal()}
                disabled={saving}
                aria-label="Close add source"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate transition-colors hover:bg-surface-container-low hover:text-ink disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[21px]">close</span>
              </button>
            </div>

            {/* SCROLLABLE BODY */}
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 sm:p-6">
              {projects.length === 0 && (
                <div className="rounded-xl bg-semantic-keyword/10 px-4 py-3 font-body-sm text-body-sm text-ink">
                  Create a project before adding a source. Every source must belong to at least one project.
                </div>
              )}

              {/* Source choice */}
              <div>
                <label className="mb-2 block font-label-caps text-label-caps text-slate">Choose Source</label>
                <div className="grid grid-cols-2 rounded-xl bg-surface-container-low p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('suggested')
                      setFeedUrl('')
                      setFeedTitle('')
                      setValidation('idle')
                      setValidationError(null)
                      setDiscoveredFeedUrl(null)
                    }}
                    className={`rounded-lg px-3 py-2.5 font-body-sm text-body-sm font-semibold transition-all ${
                      sourceMode === 'suggested'
                        ? 'bg-canvas text-ink shadow-sm'
                        : 'text-slate hover:text-ink'
                    }`}
                  >
                    Suggested Sources
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode('custom')
                      setFeedUrl('')
                      setFeedTitle('')
                      setValidation('idle')
                      setValidationError(null)
                      setDiscoveredFeedUrl(null)
                    }}
                    className={`rounded-lg px-3 py-2.5 font-body-sm text-body-sm font-semibold transition-all ${
                      sourceMode === 'custom'
                        ? 'bg-canvas text-ink shadow-sm'
                        : 'text-slate hover:text-ink'
                    }`}
                  >
                    Add URL
                  </button>
                </div>
                <p className="mt-2 font-metadata text-metadata text-slate">
                  Pick a publication we already know about, or paste any website / RSS URL.
                </p>
              </div>

              {sourceMode === 'suggested' ? (
                <div className="space-y-3">
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-slate">
                      search
                    </span>
                    <input
                      value={suggestedSearch}
                      onChange={(event) => setSuggestedSearch(event.target.value)}
                      className="w-full rounded-xl bg-surface-container-low py-3 pl-10 pr-4 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                      placeholder="Search BBC, ET, CNBC, India..."
                      type="text"
                    />
                  </div>

                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl bg-surface-container-low p-2">
                    {filteredSuggestedFeeds.map((feed) => {
                      const selected = feedUrl === feed.url

                      return (
                        <button
                          key={`${feed.region}-${feed.title}-${feed.url}`}
                          type="button"
                          onClick={() => selectSuggestedFeed(feed)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left transition-all ${
                            selected
                              ? 'bg-[#0B5FFF]/10 ring-1 ring-[#0B5FFF]/30'
                              : 'bg-canvas hover:bg-[#0B5FFF]/[0.05]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-body-sm text-body-sm font-semibold text-ink">{feed.title}</span>
                              <span className="rounded-full bg-surface-container-low px-2 py-0.5 font-metadata text-[10px] text-slate">
                                {feed.region}
                              </span>
                              {feed.status === 'retry' && (
                                <span
                                  title="This source may be temporarily blocked or rate-limited. PR Pulse will still validate it before connecting."
                                  className="rounded-full bg-semantic-keyword/10 px-2 py-0.5 font-metadata text-[10px] text-ink"
                                >
                                  May need retry
                                </span>
                              )}
                            </div>
                            <p className="mt-1 truncate font-metadata text-metadata text-slate">{feed.url}</p>
                          </div>

                          {selected ? (
                            <span className="material-symbols-outlined shrink-0 text-[20px] text-[#0B5FFF]">
                              check_circle
                            </span>
                          ) : (
                            <span className="material-symbols-outlined shrink-0 text-[18px] text-slate">
                              add_circle
                            </span>
                          )}
                        </button>
                      )
                    })}

                    {filteredSuggestedFeeds.length === 0 && (
                      <p className="px-3 py-5 text-center font-body-sm text-body-sm text-slate">
                        No suggested source matches your search. Use “Add URL” for a custom source.
                      </p>
                    )}
                  </div>

                  {feedUrl && (
                    <div className="rounded-xl border border-[#0B5FFF]/15 bg-[#0B5FFF]/5 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-metadata text-[10px] font-semibold uppercase tracking-wide text-[#0B5FFF]">
                            Selected source
                          </p>
                          <p className="mt-1 font-body-sm text-body-sm font-semibold text-ink">
                            {feedTitle || 'RSS source'}
                          </p>
                          <p className="mt-0.5 break-all font-metadata text-metadata text-slate">{feedUrl}</p>
                        </div>

                        {validation === 'checking' && (
                          <div className="mt-1 h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-[#0B5FFF]/30 border-t-[#0B5FFF]" />
                        )}
                        {validation === 'valid' && (
                          <span className="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-semantic-saved">
                            check_circle
                          </span>
                        )}
                        {validation === 'invalid' && (
                          <span className="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-error">
                            error
                          </span>
                        )}
                      </div>

                      <p
                        className={`mt-2 font-metadata text-metadata ${validationMessage.color}`}
                      >
                        {validationMessage.text}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="mb-2 block font-label-caps text-label-caps text-slate">Website or Feed URL</label>
                  <div className="relative">
                    <input
                      value={feedUrl}
                      onChange={(event) => setFeedUrl(event.target.value)}
                      className="w-full rounded-xl bg-surface-container-low px-4 py-3 pr-12 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                      placeholder="https://example.com or https://example.com/rss.xml"
                      type="url"
                      required
                    />

                    {validation === 'checking' && (
                      <div className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin rounded-full border-2 border-[#0B5FFF]/30 border-t-[#0B5FFF]" />
                    )}
                    {validation === 'valid' && (
                      <span className="material-symbols-outlined absolute right-4 top-1/2 -translate-y-1/2 text-[20px] text-semantic-saved">
                        check_circle
                      </span>
                    )}
                    {validation === 'invalid' && (
                      <span className="material-symbols-outlined absolute right-4 top-1/2 -translate-y-1/2 text-[20px] text-error">
                        error
                      </span>
                    )}
                  </div>

                  <p
                    className={`mt-2 flex items-center gap-1.5 font-metadata text-metadata ${validationMessage.color} ${
                      validation === 'valid' ? 'rounded-lg bg-semantic-saved/10 px-2.5 py-1.5' : ''
                    }`}
                  >
                    {validationMessage.text}
                  </p>
                </div>
              )}

              {/* Source Name */}
              <div>
                <label className="mb-2 block font-label-caps text-label-caps text-slate">Source Name</label>
                <input
                  value={feedTitle}
                  onChange={(event) => setFeedTitle(event.target.value)}
                  className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                  placeholder="Detected automatically, or enter a name"
                  type="text"
                />
              </div>

              {/* Category / Frequency */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-2 block font-label-caps text-label-caps text-slate">Category</label>
                  <select
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none focus:ring-2 focus:ring-[#0B5FFF]/30"
                  >
                    {categories.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-2 block font-label-caps text-label-caps text-slate">Sync Frequency</label>
                  <select
                    value={syncFrequencyMinutes}
                    onChange={(event) => setSyncFrequencyMinutes(Number(event.target.value))}
                    className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none focus:ring-2 focus:ring-[#0B5FFF]/30"
                  >
                    {frequencyOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Project Selection */}
              <div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <label className="font-label-caps text-label-caps text-slate">Connect to Projects</label>
                  {projects.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedProjectIds(
                          selectedProjectIds.length === projects.length ? [] : projects.map((project) => project.id),
                        )
                      }
                      className="font-metadata text-metadata font-semibold text-[#0B5FFF]"
                    >
                      {selectedProjectIds.length === projects.length ? 'Clear all' : 'Select all'}
                    </button>
                  )}
                </div>

                <div className="space-y-2 rounded-xl bg-surface-container-low p-3">
                  {projects.map((project) => (
                    <label
                      key={project.id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-canvas"
                    >
                      <input
                        type="checkbox"
                        checked={selectedProjectIds.includes(project.id)}
                        onChange={() => toggleProject(project.id)}
                        className="h-4 w-4 rounded accent-[#0B5FFF]"
                      />
                      <span className="font-body-sm text-body-sm text-ink">{project.name}</span>
                    </label>
                  ))}

                  {projects.length === 0 && (
                    <p className="px-3 py-2 font-body-sm text-body-sm text-slate">No projects available.</p>
                  )}
                </div>

                {projects.length > 0 && selectedProjectIds.length === 0 && (
                  <p className="mt-2 font-metadata text-metadata text-error">Select at least one project.</p>
                )}
              </div>

              {/* Info */}
              <div className="flex gap-3 rounded-xl bg-[#0B5FFF]/5 p-4">
                <span className="material-symbols-outlined shrink-0 text-[19px] text-[#0B5FFF]">info</span>
                <p className="font-body-sm text-body-sm text-[#0B5FFF]">
                  Saving creates the RSS feed and its project connection together. No manual database insert is
                  required.
                </p>
              </div>
            </div>

            {/* FIXED FOOTER */}
            <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-border bg-surface-container-low p-4 sm:flex-row sm:justify-end sm:p-6">
              <button
                type="button"
                onClick={() => closeModal()}
                disabled={saving}
                className="rounded-full px-6 py-2.5 font-body-sm text-body-sm font-semibold text-ink transition-colors hover:bg-surface-container disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={saving || validation !== 'valid' || selectedProjectIds.length === 0 || projects.length === 0}
                className="flex items-center justify-center gap-2 rounded-full bg-[#0B5FFF] px-6 py-2.5 font-body-sm text-body-sm font-semibold text-white transition-all hover:bg-[#0B5FFF]/85 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving && <span className="material-symbols-outlined animate-spin text-[18px]">sync</span>}
                {saving ? 'Connecting…' : 'Connect Source'}
              </button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </div>
  )
}