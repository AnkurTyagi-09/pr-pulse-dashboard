import { useEffect, useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { api, ApiError } from '../lib/api'

type SavedItemType = 'story' | 'opportunity' | 'pr_direction'

type SavedItem = {
  id: string
  item_type: SavedItemType
  status: string
  saved_at: string
  notes: string | null
  preview: { title: string; description: string | null } | null
}

const filters: { key: 'all' | SavedItemType; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'story', label: 'Stories' },
  { key: 'opportunity', label: 'Opportunities' },
  { key: 'pr_direction', label: 'PR Directions' },
]

const typeAccent: Record<SavedItemType, string> = {
  story: '#0B5FFF', // trust-blue-600
  opportunity: '#138A62', // spec success — matches Projects/Dashboard "Saved"/"Healthy" states
  pr_direction: '#6558D9', // spec ai-accent — reserved for AI-generated content, per spec section 4
}

const typeIcon: Record<SavedItemType, string> = {
  story: 'auto_awesome',
  opportunity: 'campaign',
  pr_direction: 'explore',
}

export default function Saved() {
  const { workspace } = useAuth()
  const [activeFilter, setActiveFilter] = useState<'all' | SavedItemType>('all')
  const [items, setItems] = useState<SavedItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!workspace) return
    let cancelled = false
    setLoading(true)
    setError(null)

    const query = activeFilter === 'all' ? '' : `&itemType=${activeFilter}`
    api
      .get<{ savedItems: SavedItem[] }>(`/api/saved?workspaceId=${workspace.id}${query}`)
      .then((res) => !cancelled && setItems(res.savedItems))
      .catch((err) => !cancelled && setError(err instanceof ApiError ? err.message : 'Failed to load saved items.'))
      .finally(() => !cancelled && setLoading(false))

    return () => {
      cancelled = true
    }
  }, [workspace, activeFilter])

  const removeItem = async (id: string) => {
    const item = items.find((i) => i.id === id)
    const label = item?.preview?.title || 'this item'
    if (!window.confirm(`Remove "${label}" from Saved Assets?`)) return

    const previousItems = items
    setItems((prev) => prev.filter((i) => i.id !== id))
    setError(null)
    try {
      await api.delete(`/api/saved/${id}`)
    } catch (err) {
      setItems(previousItems)
      setError(err instanceof ApiError ? err.message : 'Failed to remove item.')
    }
  }

  const distribution: SavedItemType[] = ['story', 'opportunity', 'pr_direction']
  const counts = Object.fromEntries(distribution.map((t) => [t, items.filter((i) => i.item_type === t).length]))
  const maxCount = Math.max(...distribution.map((t) => counts[t]), 1)

  return (
    <div className="min-h-full min-w-0 overflow-x-hidden pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        <header className="mb-6 flex flex-col gap-5 sm:mb-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h2 className="break-words font-headline-lg text-[28px] leading-tight text-ink sm:text-headline-lg">
              Saved Assets
            </h2>
            <p className="mt-2 max-w-2xl break-words font-body-sm text-body-sm text-slate">
              Manage your curated story ideas, media opportunities, and PR directions.
            </p>
          </div>

          <div className="-mx-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:overflow-visible lg:px-0">
            <div className="flex w-max min-w-full gap-1 rounded-2xl bg-surface-container-low p-1 sm:min-w-0 sm:rounded-full">
              {filters.map((filter) => (
                <button
                  type="button"
                  key={filter.key}
                  onClick={() => setActiveFilter(filter.key)}
                  className={`shrink-0 rounded-full px-4 py-2 font-metadata text-metadata font-medium transition-colors ${
                    activeFilter === filter.key ? 'bg-ink text-white' : 'text-slate hover:bg-surface-container'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>
        </header>

        {error && (
          <div className="mb-6 rounded-xl bg-error/10 px-4 py-3 font-body-sm text-body-sm text-error">{error}</div>
        )}

        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          <main className="min-w-0 space-y-4 lg:col-span-8">
            {loading && (
              <div className="space-y-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-32 animate-pulse rounded-2xl bg-surface-container-low" />
                ))}
              </div>
            )}

            {!loading && items.length === 0 && (
              <div className="flex flex-col items-center justify-center rounded-2xl bg-surface-container-low px-5 py-14 text-center sm:px-6 sm:py-20">
                <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-canvas sm:mb-6 sm:h-20 sm:w-20">
                  <span className="material-symbols-outlined text-[34px] text-slate sm:text-[40px]">bookmark_border</span>
                </div>
                <h3 className="mb-2 font-section-header text-section-header text-ink">No saved items yet</h3>
                <p className="max-w-sm font-body-sm text-body-sm text-slate">
                  Items you bookmark in the Feeds or Creative Lab will appear here for your review and action.
                </p>
              </div>
            )}

            {items.map((item) => {
              const accent = typeAccent[item.item_type]
              return (
                <article key={item.id} className="group min-w-0 rounded-2xl bg-canvas p-4 ring-1 ring-border transition-all duration-200 ease-out hover:-translate-y-[3px] hover:shadow-[0_16px_32px_-14px_rgba(6,27,58,0.16)] hover:ring-[#0B5FFF]/30 motion-reduce:transform-none sm:p-6">
                  <div className="mb-4 flex min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: `${accent}1A`, color: accent }}>
                        <span className="material-symbols-outlined text-[19px]">{typeIcon[item.item_type]}</span>
                      </span>
                      <span className="max-w-full break-words rounded-full px-2.5 py-1 font-label-caps text-[10px]" style={{ backgroundColor: `${accent}1A`, color: accent }}>
                        {item.item_type.replace('_', ' ')}
                      </span>
                    </div>
                    <button
                      onClick={() => removeItem(item.id)}
                      title="Remove"
                      className="rounded-full p-2 text-slate transition-colors hover:bg-error-container/20 hover:text-error"
                    >
                      <span className="material-symbols-outlined text-[18px]">archive</span>
                    </button>
                  </div>

                  <h3 className="mb-2 break-words font-section-header text-[17px] leading-snug text-ink sm:text-section-header">
                    {item.preview?.title ?? 'Untitled'}
                  </h3>
                  {item.preview?.description && (
                    <p className="mb-5 break-words font-body-sm text-body-sm leading-relaxed text-slate">
                      {item.preview.description}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3 border-t border-border pt-4 font-metadata text-metadata">
                    <div>
                      <p className="mb-1 font-label-caps text-[10px] text-slate">Saved</p>
                      <p className="text-ink">{new Date(item.saved_at).toLocaleDateString()}</p>
                    </div>
                    <div>
                      <p className="mb-1 font-label-caps text-[10px] text-slate">Status</p>
                      <span className="inline-flex items-center rounded-full bg-surface-container-low px-2 py-0.5 text-[10px] font-bold text-ink">
                        {item.status}
                      </span>
                    </div>
                  </div>
                </article>
              )
            })}
          </main>

          <aside className="min-w-0 space-y-6 lg:col-span-4">
            <section className="rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-6">
              <h3 className="mb-5 font-label-caps text-label-caps text-slate">Saved Distribution</h3>
              <div className="space-y-4">
                {distribution.map((type) => (
                  <div key={type}>
                    <div className="mb-1.5 flex justify-between gap-4 font-metadata text-metadata">
                      <span className="break-words text-slate capitalize">{type.replace('_', ' ')}</span>
                      <span className="shrink-0 font-bold text-ink">{counts[type]}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-low">
                      <div
                        className="h-full rounded-full transition-[width] duration-700 ease-out"
                        style={{ width: `${(counts[type] / maxCount) * 100}%`, backgroundColor: typeAccent[type] }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  )
}