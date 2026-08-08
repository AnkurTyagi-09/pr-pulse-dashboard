import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { api, ApiError } from '../lib/api'

type Project = {
  id: string
  name: string
  client_description: string | null
  icon: string
  monitoring_status: 'setup_incomplete' | 'active' | 'paused' | 'archived'
  created_at: string
}

type CreateProjectResponse = Partial<Project> & {
  project?: Project
  data?: Project
}

type ProjectHealth = {
  status: 'setup_incomplete' | 'source_attention' | 'active' | 'paused'
  activeSourceCount: number
  totalSourceCount: number
  sourcesNeedingAttention: number
  matchesToday: number
  savedOpportunities: number
  lastSuccessfulSync: string | null
}

type ProjectKeyword = { id: string; keyword: string; weight: number }

const statusLabel: Record<ProjectHealth['status'], { label: string; dot: string }> = {
  active: { label: 'Monitoring active', dot: 'bg-semantic-saved' },
  setup_incomplete: { label: 'Setup incomplete', dot: 'bg-semantic-keyword' },
  source_attention: { label: 'Source attention', dot: 'bg-error' },
  paused: { label: 'Paused', dot: 'bg-slate' },
}

function timeAgo(iso: string | null) {
  if (!iso) return 'never'
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

function parseKeywords(value: string) {
  return Array.from(
    new Set(
      value
        .split(/[,\n]/)
        .map((keyword) => keyword.trim())
        .filter(Boolean),
    ),
  )
}

export default function Projects() {
  const { workspace } = useAuth()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [projects, setProjects] = useState<Project[]>([])
  const [health, setHealth] = useState<Record<string, ProjectHealth>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newKeywords, setNewKeywords] = useState('')
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  // Editing keywords for an existing project (separate from the "new
  // project" create form above).
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [editKeywords, setEditKeywords] = useState<ProjectKeyword[]>([])
  const [editKeywordsLoading, setEditKeywordsLoading] = useState(false)
  const [editKeywordsError, setEditKeywordsError] = useState<string | null>(null)
  const [newEditKeyword, setNewEditKeyword] = useState('')
  const [addingKeyword, setAddingKeyword] = useState(false)
  const [removingKeywordId, setRemovingKeywordId] = useState<string | null>(null)

  // Deep link from Dashboard's "Create Project" button (/projects?create=true).
  useEffect(() => {
    if (searchParams.get('create') === 'true') {
      setShowCreateForm(true)
      const next = new URLSearchParams(searchParams)
      next.delete('create')
      setSearchParams(next, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadProjects = async () => {
    if (!workspace) return
    setLoading(true)
    setError(null)
    try {
      const { projects: fetchedProjects } = await api.get<{ projects: Project[] }>(
        `/api/projects?workspaceId=${workspace.id}`,
      )
      setProjects(fetchedProjects)

      const healthEntries = await Promise.all(
        fetchedProjects.map(async (p) => {
          const h = await api.get<ProjectHealth>(`/api/projects/${p.id}/health`)
          return [p.id, h] as const
        }),
      )
      setHealth(Object.fromEntries(healthEntries))
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load projects.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProjects()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace])

  const openProject = (projectId: string) => {
    navigate(`/creative-lab?projectId=${encodeURIComponent(projectId)}`)
  }

  const handleDelete = async (project: Project) => {
    if (
      !window.confirm(
        `Delete "${project.name}"? This stops monitoring and removes its keywords, sources, and matches. This can't be undone.`,
      )
    ) {
      return
    }

    setDeletingId(project.id)
    setError(null)

    const previousProjects = projects
    setProjects((current) => current.filter((p) => p.id !== project.id))

    try {
      await api.delete(`/api/projects/${project.id}`)
    } catch (err) {
      setProjects(previousProjects)
      setError(err instanceof ApiError ? err.message : 'Failed to delete this project.')
    } finally {
      setDeletingId(null)
    }
  }

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const projectName = newName.trim()
    const keywords = parseKeywords(newKeywords)

    if (!workspace || !projectName || keywords.length === 0) return

    setCreating(true)
    setError(null)
    let createdProject: Project | null = null

    try {
      const response = await api.post<CreateProjectResponse>('/api/projects', {
        workspaceId: workspace.id,
        name: projectName,
      })

      createdProject = response.project ?? response.data ?? (response.id ? (response as Project) : null)

      if (!createdProject?.id) {
        throw new Error('The backend created the project but did not return its ID.')
      }

      await Promise.all(
        keywords.map((keyword) =>
          api.post(`/api/projects/${createdProject!.id}/keywords`, {
            keyword,
            weight: 1,
          }),
        ),
      )

      setNewName('')
      setNewKeywords('')
      setShowCreateForm(false)
      await loadProjects()
    } catch (err) {
      if (createdProject) {
        setError(
          err instanceof ApiError
            ? `Project created, but keywords could not be saved: ${err.message}`
            : 'Project created, but keywords could not be saved. Check the backend keywords route.',
        )
      } else {
        setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Failed to create project.')
      }
    } finally {
      setCreating(false)
    }
  }

  const openEditKeywords = async (project: Project) => {
    setEditingProject(project)
    setEditKeywordsError(null)
    setNewEditKeyword('')
    setEditKeywordsLoading(true)
    try {
      const { keywords } = await api.get<{ keywords: ProjectKeyword[] }>(`/api/projects/${project.id}/keywords`)
      setEditKeywords(keywords)
    } catch (err) {
      setEditKeywordsError(err instanceof ApiError ? err.message : 'Failed to load keywords.')
    } finally {
      setEditKeywordsLoading(false)
    }
  }

  const closeEditKeywords = () => {
    setEditingProject(null)
    setEditKeywords([])
    setEditKeywordsError(null)
  }

  const addEditKeyword = async (event: FormEvent) => {
    event.preventDefault()
    const keyword = newEditKeyword.trim()
    if (!editingProject || !keyword) return

    setAddingKeyword(true)
    setEditKeywordsError(null)
    try {
      const { keyword: created } = await api.post<{ keyword: ProjectKeyword }>(
        `/api/projects/${editingProject.id}/keywords`,
        { keyword, weight: 1 },
      )
      setEditKeywords((current) => [...current, created])
      setNewEditKeyword('')
    } catch (err) {
      setEditKeywordsError(err instanceof ApiError ? err.message : 'Failed to add keyword.')
    } finally {
      setAddingKeyword(false)
    }
  }

  const removeEditKeyword = async (keywordId: string) => {
    if (!editingProject) return
    setRemovingKeywordId(keywordId)
    setEditKeywordsError(null)
    const previous = editKeywords
    setEditKeywords((current) => current.filter((k) => k.id !== keywordId))
    try {
      await api.delete(`/api/projects/${editingProject.id}/keywords/${keywordId}`)
    } catch (err) {
      setEditKeywords(previous)
      setEditKeywordsError(err instanceof ApiError ? err.message : 'Failed to remove keyword.')
    } finally {
      setRemovingKeywordId(null)
    }
  }

  const parsedKeywordCount = parseKeywords(newKeywords).length

  return (
    <div className="min-h-full min-w-0 overflow-x-hidden pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
        <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 className="font-headline-lg text-[28px] leading-tight text-ink sm:text-headline-lg">Projects</h2>
            <p className="mt-2 font-body-sm text-body-sm text-slate">
              Manage your PR projects, keywords and news sources.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#0B5FFF] px-6 py-3 font-body-sm text-body-sm font-semibold text-white transition-colors hover:bg-[#0B5FFF]/85 sm:w-auto"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            New Project
          </button>
        </div>

        {error && (
          <div className="mb-6 rounded-xl bg-error/10 px-4 py-3 font-body-sm text-body-sm text-error">{error}</div>
        )}

        {showCreateForm && (
          <form onSubmit={handleCreate} className="mb-8 rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-6">
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <label htmlFor="project-name" className="mb-2 block font-label-caps text-label-caps text-slate">
                  Project name
                </label>
                <input
                  id="project-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Enterprise AI India"
                  className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none focus:ring-2 focus:ring-[#0B5FFF]/30"
                  required
                />
              </div>

              <div>
                <label htmlFor="project-keywords" className="mb-2 block font-label-caps text-label-caps text-slate">
                  Tracking keywords
                </label>
                <textarea
                  id="project-keywords"
                  value={newKeywords}
                  onChange={(e) => setNewKeywords(e.target.value)}
                  rows={3}
                  placeholder="Adobe, generative AI, Firefly\nAdd commas or one keyword per line"
                  className="w-full resize-y rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none focus:ring-2 focus:ring-[#0B5FFF]/30"
                  required
                />
                <p className="mt-2 font-metadata text-metadata text-slate">
                  {parsedKeywordCount} {parsedKeywordCount === 1 ? 'keyword' : 'keywords'} ready to save.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                disabled={creating}
                className="rounded-full px-5 py-2.5 font-body-sm text-body-sm font-semibold text-slate hover:bg-surface-container-low disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !newName.trim() || parsedKeywordCount === 0}
                className="rounded-full bg-ink px-6 py-2.5 font-body-sm text-body-sm font-semibold text-white hover:bg-[#0B5FFF] disabled:opacity-50"
              >
                {creating ? 'Creating project…' : 'Create project'}
              </button>
            </div>
          </form>
        )}

        {loading && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-48 animate-pulse rounded-2xl bg-surface-container-low" />
            ))}
          </div>
        )}

        {!loading && projects.length === 0 && (
          <div className="rounded-2xl bg-surface-container-low p-10 text-center">
            <p className="font-body-sm text-body-sm text-slate">
              No projects yet. Create one above to start monitoring signals.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const h = health[project.id]
            const status = statusLabel[h?.status ?? 'setup_incomplete']
            const isDeleting = deletingId === project.id
            return (
              <div key={project.id} className={`group relative ${isDeleting ? 'pointer-events-none opacity-50' : ''}`}>
                {/* Layered "sheet" behind the card — the spec's restrained way of
                    suggesting depth without a literal rendered 3D object. */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 translate-x-[5px] translate-y-[5px] rounded-2xl bg-border/70 opacity-0 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:hidden"
                />
                <div className="relative flex w-full flex-col rounded-2xl bg-canvas p-6 ring-1 ring-border transition-all duration-200 ease-out hover:-translate-y-1 hover:shadow-[0_16px_32px_-14px_rgba(6,27,58,0.16)] hover:ring-[#0B5FFF]/50 motion-reduce:transform-none">
                <button
                  type="button"
                  onClick={() => void openEditKeywords(project)}
                  disabled={isDeleting}
                  title="Edit keywords"
                  aria-label={`Edit keywords for ${project.name}`}
                  className="absolute right-12 top-4 z-10 rounded-full p-1.5 text-slate opacity-0 transition-colors hover:bg-[#0B5FFF]/10 hover:text-[#0B5FFF] focus:opacity-100 disabled:opacity-50 group-hover:opacity-100"
                >
                  <span className="material-symbols-outlined text-[18px]">edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleDelete(project)}
                  disabled={isDeleting}
                  title="Delete project"
                  aria-label={`Delete ${project.name}`}
                  className="absolute right-4 top-4 z-10 rounded-full p-1.5 text-slate opacity-0 transition-colors hover:bg-error/10 hover:text-error focus:opacity-100 disabled:opacity-50 group-hover:opacity-100"
                >
                  <span className={`material-symbols-outlined text-[18px] ${isDeleting ? 'animate-spin' : ''}`}>
                    {isDeleting ? 'sync' : 'delete'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => openProject(project.id)}
                  disabled={isDeleting}
                  className="flex w-full flex-col text-left focus:outline-none"
                  aria-label={`Open ${project.name} in Creative Lab`}
                >
                <div className="mb-4 flex items-start justify-between gap-3 pr-8">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-signal-blue-tint text-secondary">
                      <span className="material-symbols-outlined text-[19px]">{project.icon}</span>
                    </div>
                    <h3 className="font-section-header text-section-header text-ink">{project.name}</h3>
                  </div>
                </div>

                <span className="mb-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-surface-container-low px-2.5 py-1 font-label-caps text-[10px] text-slate">
                  <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                  {status.label}
                </span>

                {project.client_description && (
                  <p className="mb-4 line-clamp-2 font-body-sm text-body-sm text-slate">{project.client_description}</p>
                )}

                <div className="mt-auto grid w-full grid-cols-2 gap-3 border-t border-border pt-4 font-metadata text-metadata text-slate">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-semantic-rss">rss_feed</span>
                    {h?.activeSourceCount ?? 0} active sources
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-secondary">bolt</span>
                    {h?.matchesToday ?? 0} matches today
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-semantic-saved">bookmark</span>
                    {h?.savedOpportunities ?? 0} saved
                  </span>
                  {h && h.sourcesNeedingAttention > 0 && (
                    <span className="flex items-center gap-1.5 text-error">
                      <span className="material-symbols-outlined text-[16px]">warning</span>
                      {h.sourcesNeedingAttention} need attention
                    </span>
                  )}
                </div>

                <div className="mt-4 flex w-full items-center justify-between border-t border-border pt-4">
                  <span className="font-metadata text-metadata text-slate">
                    Last update {timeAgo(h?.lastSuccessfulSync ?? null)}
                  </span>
                  <span className="flex items-center gap-1 font-metadata text-metadata font-semibold text-[#0B5FFF]">
                    Open in Creative Lab
                    <span className="material-symbols-outlined text-[16px] transition-transform group-hover:translate-x-0.5">
                      arrow_forward
                    </span>
                  </span>
                </div>
                </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {editingProject && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4"
          onClick={closeEditKeywords}
        >
          <div
            className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-canvas p-5 sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="font-section-header text-section-header text-ink">Edit keywords</h3>
                <p className="mt-1 font-body-sm text-body-sm text-slate">{editingProject.name}</p>
              </div>
              <button
                type="button"
                onClick={closeEditKeywords}
                aria-label="Close"
                className="shrink-0 rounded-full p-2 text-slate hover:bg-surface-container-low hover:text-ink"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {editKeywordsError && (
              <div className="mb-4 rounded-xl bg-error/10 px-4 py-3 font-body-sm text-body-sm text-error">
                {editKeywordsError}
              </div>
            )}

            {editKeywordsLoading ? (
              <div className="flex flex-wrap gap-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-8 w-24 animate-pulse rounded-full bg-surface-container-low" />
                ))}
              </div>
            ) : editKeywords.length === 0 ? (
              <p className="font-body-sm text-body-sm text-slate">No keywords yet — add one below.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {editKeywords.map((kw) => (
                  <span
                    key={kw.id}
                    className="flex items-center gap-1.5 rounded-full bg-surface-container-low py-1.5 pl-3 pr-1.5 font-body-sm text-body-sm text-ink"
                  >
                    {kw.keyword}
                    <button
                      type="button"
                      onClick={() => void removeEditKeyword(kw.id)}
                      disabled={removingKeywordId === kw.id}
                      aria-label={`Remove ${kw.keyword}`}
                      className="rounded-full p-0.5 text-slate transition-colors hover:bg-error/10 hover:text-error disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        {removingKeywordId === kw.id ? 'sync' : 'close'}
                      </span>
                    </button>
                  </span>
                ))}
              </div>
            )}

            <form onSubmit={addEditKeyword} className="mt-5 flex gap-2">
              <input
                value={newEditKeyword}
                onChange={(e) => setNewEditKeyword(e.target.value)}
                placeholder="Add a keyword…"
                className="min-w-0 flex-1 rounded-xl bg-surface-container-low px-4 py-2.5 font-body-sm text-body-sm outline-none focus:ring-2 focus:ring-[#0B5FFF]/30"
              />
              <button
                type="submit"
                disabled={addingKeyword || !newEditKeyword.trim()}
                className="shrink-0 rounded-full bg-ink px-5 py-2.5 font-body-sm text-body-sm font-semibold text-white hover:bg-[#0B5FFF] disabled:opacity-50"
              >
                {addingKeyword ? 'Adding…' : 'Add'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}