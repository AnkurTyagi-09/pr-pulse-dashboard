import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { api, ApiError } from '../lib/api'
import { supabase } from '../lib/supabaseClient'

type Tab = 'profile' | 'workspace' | 'monitoring' | 'privacy' | 'support'

type Project = { id: string; name: string }

type ProjectMonitoringSettings = {
  relevance_threshold: number
  monitoring_enabled: boolean
  auto_classification: boolean
}

type UserPreferences = {
  default_dashboard_period: string
  timezone: string
}

const tabs: { id: Tab; label: string; icon: string }[] = [
  { id: 'profile', label: 'Profile', icon: 'person' },
  { id: 'workspace', label: 'Workspace', icon: 'workspaces' },
  { id: 'monitoring', label: 'Monitoring', icon: 'monitoring' },
  { id: 'privacy', label: 'Data & Privacy', icon: 'security' },
  { id: 'support', label: 'Support', icon: 'support_agent' },
]

const refreshOptions = ['Real-time', '5 Minutes', 'Hourly'] as const

const DEFAULT_AVATAR =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuAvnLVYdrJ4MPCEmjP_6NqLPWaI9UbBmQkOVfFRcWlPVVVQtZMN5I7rewSXCje3_DbPuFh7MZucLCPk32bQWISPJ37MhFPMGBgeJbvJa3kzU3VkwlgbwKvwwVk2_PNtxg4WuYyCJThz74itVtgcY1yAdEfzgOyzOy8HSerDUkbAWu9zV8ezWuqvype7oiJgdL48xGVZ9EIVUUAbETRvFgE4JGLaeAJyiSScxBMZUnjTm-gY9IlzNnTI'

export default function Settings() {
  const { workspace, user, refreshUser, signOut } = useAuth()
  const [activeTab, setActiveTab] = useState<Tab>('profile')

  // --- Monitoring tab: real, project-scoped (project_monitoring_settings) ---
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null)
  const [relevance, setRelevance] = useState(60)
  const [aiEnabled, setAiEnabled] = useState(true)
  const [monitoringLoading, setMonitoringLoading] = useState(true)
  const [monitoringSaving, setMonitoringSaving] = useState(false)
  const [monitoringError, setMonitoringError] = useState<string | null>(null)

  // --- Personal preferences (real, via user_preferences) ---
  const [timezone, setTimezone] = useState('UTC')
  const [dateRange, setDateRange] = useState('7d')
  const [prefsSaving, setPrefsSaving] = useState(false)
  const [prefsError, setPrefsError] = useState<string | null>(null)

  // --- Profile (real, via supabase.auth.updateUser -> user_metadata) ---
  const [fullName, setFullName] = useState(user?.user_metadata?.full_name ?? '')
  const [jobTitle, setJobTitle] = useState(user?.user_metadata?.job_title ?? '')
  const [avatarUrl, setAvatarUrl] = useState(user?.user_metadata?.avatar_url ?? '')
  const [profileSaving, setProfileSaving] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // --- Not yet backed by an endpoint — local UI state only for now ---
  const [refreshPref, setRefreshPref] = useState<(typeof refreshOptions)[number]>('Real-time')
  const [emailAlerts, setEmailAlerts] = useState(true)
  const [workspaceName, setWorkspaceName] = useState(workspace?.name ?? '')

  // --- Data & Privacy: export + delete account (real, via /api/settings/export and /api/settings/account) ---
  const [exportLoading, setExportLoading] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [privacyError, setPrivacyError] = useState<string | null>(null)

  useEffect(() => {
    if (!workspace) return
    api
      .get<{ projects: Project[] }>(`/api/projects?workspaceId=${workspace.id}`)
      .then((res) => {
        setProjects(res.projects)
        setSelectedProjectId(res.projects[0]?.id ?? null)
      })
      .catch(() => setMonitoringError('Failed to load projects.'))

    api
      .get<{ preferences: UserPreferences | null }>('/api/settings/preferences')
      .then((res) => {
        if (res.preferences) {
          setTimezone(res.preferences.timezone)
          setDateRange(res.preferences.default_dashboard_period)
        }
      })
      .catch(() => { })
  }, [workspace])

  useEffect(() => {
    if (!selectedProjectId) return
    setMonitoringLoading(true)
    api
      .get<{ settings: ProjectMonitoringSettings | null }>(`/api/settings/project/${selectedProjectId}`)
      .then((res) => {
        if (res.settings) {
          setRelevance(res.settings.relevance_threshold)
          setAiEnabled(res.settings.auto_classification)
        }
      })
      .catch((err) => setMonitoringError(err instanceof ApiError ? err.message : 'Failed to load settings.'))
      .finally(() => setMonitoringLoading(false))
  }, [selectedProjectId])

  const saveMonitoringSettings = async (patch: Partial<ProjectMonitoringSettings>) => {
    if (!selectedProjectId) return
    setMonitoringSaving(true)
    try {
      await api.patch(`/api/settings/project/${selectedProjectId}`, {
        relevanceThreshold: patch.relevance_threshold,
        autoClassification: patch.auto_classification,
      })
    } catch (err) {
      setMonitoringError(err instanceof ApiError ? err.message : 'Failed to save.')
    } finally {
      setMonitoringSaving(false)
    }
  }

  const savePreferences = async (patch: { timezone?: string; defaultDashboardPeriod?: string }) => {
    setPrefsSaving(true)
    setPrefsError(null)
    try {
      await api.patch('/api/settings/preferences', patch)
    } catch (err) {
      console.error('Failed to save preferences:', err)
      setPrefsError(err instanceof ApiError ? err.message : 'Failed to save. Please try again.')
    } finally {
      setPrefsSaving(false)
    }
  }

  // Saves full name + job title to Supabase auth user_metadata, then
  // refreshes the shared auth session so Sidebar (and anywhere else using
  // useAuth()) picks up the change immediately.
  const saveProfile = async () => {
    setProfileSaving(true)
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: fullName, job_title: jobTitle } })
      if (error) throw error
      await refreshUser()
    } finally {
      setProfileSaving(false)
    }
  }

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = '' // allow re-selecting the same file later
    if (!file || !user) return

    if (!file.type.startsWith('image/')) {
      setAvatarError('Please choose an image file.')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setAvatarError('Image must be under 5MB.')
      return
    }

    setAvatarError(null)
    setAvatarUploading(true)
    try {
      const ext = file.name.split('.').pop()
      const path = `${user.id}/avatar.${ext}`

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, file, { upsert: true, cacheControl: '3600' })
      if (uploadError) throw uploadError

      const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(path)
      const publicUrl = `${publicUrlData.publicUrl}?t=${Date.now()}` // cache-bust so the new photo shows right away

      const { error: updateError } = await supabase.auth.updateUser({ data: { avatar_url: publicUrl } })
      if (updateError) throw updateError

      setAvatarUrl(publicUrl)
      await refreshUser()
    } catch (err) {
      console.error('Avatar upload failed:', err)
      setAvatarError('Failed to upload photo. Please try again.')
    } finally {
      setAvatarUploading(false)
    }
  }

  // Downloads a JSON snapshot of the workspace's data. Uses a direct fetch
  // (not the api.get() wrapper) because we need the raw file body + the
  // Content-Disposition filename, not a parsed JSON object.
  const handleExportData = async () => {
    if (!workspace) return
    setExportLoading(true)
    setPrivacyError(null)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const baseUrl = (import.meta as any).env.VITE_API_BASE_URL ?? 'http://localhost:3000'
      const res = await fetch(`${baseUrl}/api/settings/export?workspaceId=${workspace.id}`, {
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      })
      if (!res.ok) throw new Error(`Export failed (${res.status})`)

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `pr-pulse-export-${workspace.id}.json`
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      setPrivacyError('Failed to export data. Please try again.')
    } finally {
      setExportLoading(false)
    }
  }

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== 'DELETE') return
    setDeleteLoading(true)
    setPrivacyError(null)
    try {
      await api.delete('/api/settings/account')
      await signOut()
    } catch (err) {
      setPrivacyError(err instanceof ApiError ? err.message : 'Failed to delete account. Please try again.')
      setDeleteLoading(false)
    }
  }

  return (
    <div className="min-w-0 px-4 py-6 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-8 lg:px-10 lg:py-10">
      <div className="mx-auto w-full max-w-[1200px]">
        <header className="mb-6 sm:mb-8">
          <p className="mb-2 font-label-caps text-label-caps text-[#0B5FFF]">Workspace controls</p>
          <h2 className="break-words font-headline-lg text-[28px] leading-tight text-ink sm:text-headline-lg">
            Settings
          </h2>
          <p className="mt-2 max-w-2xl font-body-sm text-body-sm leading-relaxed text-slate">
            Manage your PR Pulse profile, workspace, monitoring preferences, privacy controls, and support access.
          </p>
        </header>

        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
          <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
            <nav
              aria-label="Settings sections"
              className="custom-scrollbar flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0"
            >
              {tabs.map((tab) => {
                const isActive = tab.id === activeTab

                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative flex shrink-0 items-center gap-2.5 rounded-full px-4 py-2.5 text-left font-body-sm text-body-sm transition-colors lg:w-full lg:shrink ${isActive
                      ? 'bg-ink font-semibold text-white lg:bg-surface-container-low lg:text-ink'
                      : 'text-slate hover:bg-surface-container-low'
                      }`}
                  >
                    {isActive && (
                      <span className="absolute left-0 top-1/2 hidden h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#0B5FFF] lg:block" />
                    )}
                    <span
                      className={`material-symbols-outlined shrink-0 text-[19px] ${isActive ? 'text-white lg:text-[#0B5FFF]' : ''
                        }`}
                    >
                      {tab.icon}
                    </span>
                    <span className="whitespace-nowrap">{tab.label}</span>
                  </button>
                )
              })}
            </nav>
          </aside>

          <main className="min-w-0">
            {activeTab === 'monitoring' && (
              <section className="space-y-5 sm:space-y-6">
                <PageHeading
                  title="Monitoring"
                  description="Configure how PR Pulse collects RSS signals, filters relevance, and prepares opportunities for review."
                />

                {projects.length > 0 && (
                  <div className="max-w-xs">
                    <label className="mb-2 block font-label-caps text-label-caps text-slate">Project</label>
                    <select
                      value={selectedProjectId ?? ''}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="w-full rounded-xl bg-surface-container-low px-4 py-2.5 font-body-sm text-body-sm outline-none focus:ring-2 focus:ring-[#0B5FFF]/30"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {monitoringError && (
                  <p className="font-body-sm text-body-sm text-error">{monitoringError}</p>
                )}

                <div className="space-y-6 rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-6 lg:p-7">
                  <SettingRow
                    title="Default dashboard period"
                    description="Choose the observation window used when the dashboard first opens (saved to your account)."
                  >
                    <select
                      value={dateRange}
                      onChange={(event) => {
                        setDateRange(event.target.value)
                        savePreferences({ defaultDashboardPeriod: event.target.value })
                      }}
                      className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30 sm:w-52"
                    >
                      <option value="24h">Last 24 hours</option>
                      <option value="7d">Last 7 days</option>
                      <option value="30d">Last 30 days</option>
                      <option value="qtd">Quarter to date</option>
                    </select>
                  </SettingRow>

                  <Divider />

                  <SettingRow
                    title="Relevance filter"
                    description={`Hide low-confidence mentions below the selected AI relevance threshold for ${projects.find((p) => p.id === selectedProjectId)?.name ?? 'this project'
                      }.${monitoringSaving ? ' Saving…' : ''}`}
                  >
                    <div className="flex w-full items-center gap-4 sm:w-56">
                      <input
                        value={relevance}
                        onChange={(event) => {
                          const value = Number(event.currentTarget.value)
                          setRelevance(value)
                        }}
                        onPointerUp={(event) => {
                          const value = Number(event.currentTarget.value)
                          setRelevance(value)
                          void saveMonitoringSettings({ relevance_threshold: value })
                        }}
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        disabled={monitoringLoading || !selectedProjectId}
                        aria-label="Signal relevance threshold"
                        className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[#0B5FFF] disabled:opacity-50"
                      />
                      <span className="w-11 shrink-0 text-right font-metadata text-metadata font-bold text-[#0B5FFF]">
                        {relevance}%
                      </span>
                    </div>
                  </SettingRow>

                  <Divider />

                  <SettingRow
                    title="Feed refresh preference"
                    description="Control how often connected RSS and Atom sources are checked for new signals."
                  >
                    <div className="grid w-full grid-cols-1 gap-2 min-[420px]:grid-cols-3 sm:w-auto">
                      {refreshOptions.map((option) => (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setRefreshPref(option)}
                          className={`rounded-full px-4 py-2 font-metadata text-metadata font-semibold transition-colors ${refreshPref === option
                            ? 'bg-[#0B5FFF]/10 text-[#0B5FFF] ring-1 ring-[#0B5FFF]/30'
                            : 'bg-surface-container-low text-slate hover:text-ink'
                            }`}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </SettingRow>

                  <Divider />

                  <SettingRow
                    title="Opportunity alerts"
                    description="Receive a notification when PR Pulse detects a high-relevance signal for an active project."
                  >
                    <Toggle
                      checked={emailAlerts}
                      onChange={() => setEmailAlerts((value) => !value)}
                      label={emailAlerts ? 'Alerts enabled' : 'Alerts disabled'}
                    />
                  </SettingRow>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border-t-2 border-t-[#0B5FFF] bg-surface-container-low p-4 sm:gap-4 sm:p-6">
                  <span className="material-symbols-outlined shrink-0 text-[21px] text-[#0B5FFF]">smart_toy</span>
                  <div className="min-w-0">
                    <p className="font-body-md font-semibold text-ink">AI signal classification</p>
                    <p className="mt-1 font-body-sm text-body-sm leading-relaxed text-slate">
                      PR Pulse can group related coverage, tag likely relevance, and prepare a recommended direction.
                      Every recommendation remains a starting point and should be reviewed before use.
                    </p>
                    <div className="mt-4">
                      <Toggle
                        checked={aiEnabled}
                        onChange={() => {
                          const next = !aiEnabled
                          setAiEnabled(next)
                          saveMonitoringSettings({ auto_classification: next })
                        }}
                        label={aiEnabled ? 'Enabled for active projects' : 'Disabled'}
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'profile' && (
              <section className="space-y-5 sm:space-y-6">
                <PageHeading
                  title="Profile details"
                  description="Update the identity shown across your PR Pulse workspace."
                />

                <div className="rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-7 lg:p-9">
                  <div className="flex flex-col items-center text-center">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleAvatarChange}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={avatarUploading}
                      className="group relative rounded-full disabled:opacity-60"
                      aria-label="Change profile photo"
                    >
                      <img
                        className="h-24 w-24 rounded-full object-cover sm:h-28 sm:w-28"
                        alt="Profile avatar"
                        src={avatarUrl || DEFAULT_AVATAR}
                      />
                      <span className="absolute inset-0 flex items-center justify-center rounded-full bg-ink/50 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                        <span className="material-symbols-outlined text-[20px] text-white">
                          {avatarUploading ? 'progress_activity' : 'photo_camera'}
                        </span>
                      </span>
                    </button>
                    {avatarError && (
                      <p className="mt-2 font-metadata text-metadata text-error">{avatarError}</p>
                    )}
                    <h4 className="mt-4 break-words font-section-header text-section-header text-ink">{fullName}</h4>
                    <p className="mt-1 break-all font-body-sm text-body-sm text-slate">{user?.email}</p>
                  </div>

                  <div className="mt-7 grid grid-cols-1 gap-5 sm:mt-8 md:grid-cols-2 md:gap-6">
                    <Field label="Full name">
                      <input
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                        className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                        type="text"
                      />
                    </Field>
                    <Field label="Job title">
                      <input
                        value={jobTitle}
                        onChange={(event) => setJobTitle(event.target.value)}
                        className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                        type="text"
                      />
                    </Field>
                  </div>

                  <div className="mt-6 flex justify-stretch sm:justify-end">
                    <button
                      type="button"
                      onClick={saveProfile}
                      disabled={profileSaving}
                      className="w-full rounded-full bg-ink px-6 py-3 font-body-sm text-body-sm font-semibold text-white transition-colors hover:bg-[#0B5FFF] disabled:opacity-60 sm:w-auto"
                    >
                      {profileSaving ? 'Saving…' : 'Save changes'}
                    </button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'workspace' && (
              <section className="space-y-5 sm:space-y-6">
                <PageHeading
                  title="Workspace"
                  description="Set the organisation details used across projects, monitoring, and shared PR workflows."
                />

                {/*
                  NOTE: workspace name saving is not wired to a backend call yet.
                  The `workspace_settings` table (PATCH /api/settings/workspace)
                  only stores feed_collection_frequency_minutes, ai_usage_limit_per_week,
                  and data_retention_days — there's no `name` column there, and no
                  route currently updates the `workspaces` table itself. This field
                  is display-only until that endpoint exists.
                */}
                <div className="space-y-6 rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-6 lg:p-7">
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    <Field label="Workspace name">
                      <input
                        value={workspaceName}
                        onChange={(event) => setWorkspaceName(event.target.value)}
                        className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                        type="text"
                      />
                    </Field>
                    <Field label="Timezone">
                      <select
                        value={timezone}
                        onChange={(event) => {
                          setTimezone(event.target.value)
                          savePreferences({ timezone: event.target.value })
                        }}
                        className="w-full rounded-xl bg-surface-container-low px-4 py-3 font-body-sm text-body-sm outline-none transition-all focus:ring-2 focus:ring-[#0B5FFF]/30"
                      >
                        <option value="UTC">UTC</option>
                        <option value="Asia/Kolkata">India Standard Time</option>
                        <option value="Europe/London">London</option>
                        <option value="America/New_York">New York</option>
                        <option value="America/Los_Angeles">Los Angeles</option>
                      </select>
                      {prefsSaving && <span className="mt-1 block font-metadata text-metadata text-slate">Saving…</span>}
                      {prefsError && <span className="mt-1 block font-metadata text-metadata text-error">{prefsError}</span>}
                    </Field>
                  </div>

                  <Divider />

                  <div>
                    <p className="font-body-md font-semibold text-ink">Workspace access</p>
                    <p className="mt-1 font-metadata text-metadata leading-relaxed text-slate">
                      Only authenticated workspace members should be able to view projects, feeds, signals, saved
                      assets, and AI-generated directions.
                    </p>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-surface-container-low p-4">
                        <p className="font-label-caps text-[10px] text-slate">CURRENT PLAN</p>
                        <p className="mt-1 font-body-md font-semibold text-ink">Early Access</p>
                      </div>
                      <div className="rounded-xl bg-surface-container-low p-4">
                        <p className="font-label-caps text-[10px] text-slate">YOUR ROLE</p>
                        <p className="mt-1 font-body-md font-semibold text-ink">{jobTitle}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-stretch sm:justify-end">
                    <button
                      type="button"
                      disabled
                      title="Workspace rename endpoint not implemented yet"
                      className="w-full rounded-full bg-ink px-6 py-3 font-body-sm text-body-sm font-semibold text-white transition-colors hover:bg-[#0B5FFF] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                    >
                      Save workspace
                    </button>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'privacy' && (
              <section className="space-y-5 sm:space-y-6">
                <PageHeading
                  title="Data & privacy"
                  description="Manage workspace exports, account data, and access-sensitive actions."
                />

                {privacyError && <p className="font-body-sm text-body-sm text-error">{privacyError}</p>}

                <div className="divide-y divide-border rounded-2xl bg-canvas ring-1 ring-border">
                  <ActionRow
                    icon="download_for_offline"
                    title="Export workspace data"
                    description="Download a JSON archive of your workspace, projects, monitoring settings, and preferences."
                    buttonLabel={exportLoading ? 'Preparing…' : 'Start export'}
                    onClick={handleExportData}
                    disabled={exportLoading || !workspace}
                  />

                  <div className="flex flex-col gap-5 p-4 sm:p-6 md:flex-row md:items-center md:justify-between lg:p-7">
                    <div className="flex min-w-0 gap-3 sm:gap-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-error/10 text-error">
                        <span className="material-symbols-outlined text-[19px]">delete_forever</span>
                      </div>
                      <div className="min-w-0 max-w-lg">
                        <p className="font-body-md font-semibold text-ink">Delete account and data</p>
                        <p className="mt-1 font-metadata text-metadata leading-relaxed text-slate">
                          Permanently remove your account. This cannot be undone.
                        </p>
                      </div>
                    </div>
                    {!deleteConfirmOpen && (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmOpen(true)}
                        className="w-full shrink-0 rounded-full px-6 py-2.5 font-body-sm text-body-sm font-semibold text-error ring-1 ring-error transition-colors hover:bg-error hover:text-white sm:w-auto"
                      >
                        Delete account
                      </button>
                    )}
                  </div>

                  {deleteConfirmOpen && (
                    <div className="p-4 sm:p-6 lg:p-7">
                      <div className="rounded-xl bg-error/5 p-4 ring-1 ring-error/30">
                        <p className="font-body-sm text-body-sm text-ink">
                          Type <span className="font-semibold">DELETE</span> below to confirm. This permanently
                          removes your account and signs you out — it cannot be undone.
                        </p>
                        <input
                          value={deleteConfirmText}
                          onChange={(event) => setDeleteConfirmText(event.target.value)}
                          placeholder="Type DELETE"
                          className="mt-3 w-full rounded-xl bg-canvas px-4 py-2.5 font-body-sm text-body-sm outline-none ring-1 ring-border focus:ring-2 focus:ring-error/40 sm:max-w-xs"
                        />
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <button
                            type="button"
                            onClick={handleDeleteAccount}
                            disabled={deleteConfirmText !== 'DELETE' || deleteLoading}
                            className="rounded-full bg-error px-6 py-2.5 font-body-sm text-body-sm font-semibold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {deleteLoading ? 'Deleting…' : 'Permanently delete account'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteConfirmOpen(false)
                              setDeleteConfirmText('')
                            }}
                            className="rounded-full px-6 py-2.5 font-body-sm text-body-sm font-semibold text-slate ring-1 ring-border"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-canvas p-4 ring-1 ring-border sm:p-6 lg:p-7">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-low text-ink">
                      <span className="material-symbols-outlined text-[19px]">shield_lock</span>
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-body-md font-semibold text-ink">Workspace protection</h4>
                      <p className="mt-1 font-body-sm text-body-sm leading-relaxed text-slate">
                        Protected PR Pulse routes and APIs should verify authentication and workspace permissions on
                        the server. Hiding controls in the frontend alone does not protect monitoring data.
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {activeTab === 'support' && (
              <section className="space-y-5 sm:space-y-6">
                <PageHeading
                  title="Support"
                  description="Find guidance for projects, RSS sources, signals, Creative Lab, saved assets, and account access."
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <SupportCard
                    icon="menu_book"
                    title="Help centre"
                    description="Browse PR Pulse setup guides and troubleshooting steps."
                    to="/help"
                    action="Open Help & Support"
                  />
                  <SupportCard
                    icon="rss_feed"
                    title="Feed setup"
                    description="Review connected RSS sources and check feed health."
                    to="/feeds"
                    action="Manage sources"
                  />
                </div>

                <div className="rounded-2xl bg-surface-container-low p-4 sm:p-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-body-md font-semibold text-ink">Early Access support</p>
                      <p className="mt-1 font-body-sm text-body-sm leading-relaxed text-slate">
                        For account, workspace, or data requests, contact the Repute Labs representative supporting
                        your pilot workspace.
                      </p>
                    </div>
                    <span className="w-fit shrink-0 rounded-full bg-[#0B5FFF]/10 px-3 py-1.5 font-metadata text-metadata font-semibold text-[#0B5FFF]">
                      PR Pulse Early Access
                    </span>
                  </div>
                </div>
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  )
}

function PageHeading({ title, description }: { title: string; description: string }) {
  return (
    <div>
      <h3 className="break-words font-headline-lg text-[26px] leading-tight text-ink sm:text-headline-lg">{title}</h3>
      <p className="mt-2 max-w-2xl font-body-sm text-body-sm leading-relaxed text-slate">{description}</p>
    </div>
  )
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0 max-w-lg">
        <p className="font-body-md font-semibold text-ink">{title}</p>
        <p className="mt-1 font-metadata text-metadata leading-relaxed text-slate">{description}</p>
      </div>
      <div className="min-w-0 shrink-0 sm:max-w-[280px]">{children}</div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-2 block font-label-caps text-label-caps text-slate">{label}</span>
      {children}
    </label>
  )
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: () => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="flex min-w-0 items-center gap-3 text-left"
    >
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-[#0B5FFF]' : 'bg-border'
          }`}
      >
        <span
          className={`absolute left-[2px] top-[2px] h-5 w-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-5' : ''
            }`}
        />
      </span>
      <span className="font-metadata text-metadata text-slate">{label}</span>
    </button>
  )
}

function Divider() {
  return <div className="h-px bg-border" />
}

function ActionRow({
  icon,
  title,
  description,
  buttonLabel,
  danger = false,
  onClick,
  disabled = false,
}: {
  icon: string
  title: string
  description: string
  buttonLabel: string
  danger?: boolean
  onClick?: () => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-col gap-5 p-4 sm:p-6 md:flex-row md:items-center md:justify-between lg:p-7">
      <div className="flex min-w-0 gap-3 sm:gap-4">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${danger ? 'bg-error/10 text-error' : 'bg-surface-container-low text-ink'
            }`}
        >
          <span className="material-symbols-outlined text-[19px]">{icon}</span>
        </div>
        <div className="min-w-0 max-w-lg">
          <p className="font-body-md font-semibold text-ink">{title}</p>
          <p className="mt-1 font-metadata text-metadata leading-relaxed text-slate">{description}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`w-full shrink-0 rounded-full px-6 py-2.5 font-body-sm text-body-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${danger
          ? 'text-error ring-1 ring-error hover:bg-error hover:text-white'
          : 'ring-1 ring-border hover:bg-surface-container-low'
          }`}
      >
        {buttonLabel}
      </button>
    </div>
  )
}

function SupportCard({
  icon,
  title,
  description,
  to,
  action,
}: {
  icon: string
  title: string
  description: string
  to: string
  action: string
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl bg-canvas p-5 ring-1 ring-border sm:p-6">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#0B5FFF]/10 text-[#0B5FFF]">
        <span className="material-symbols-outlined text-[19px]">{icon}</span>
      </div>
      <h4 className="mt-4 font-section-header text-section-header text-ink">{title}</h4>
      <p className="mt-2 flex-1 font-body-sm text-body-sm leading-relaxed text-slate">{description}</p>
      <Link
        to={to}
        className="mt-5 inline-flex items-center gap-2 font-body-sm text-body-sm font-semibold text-[#0B5FFF]"
      >
        {action}
        <span className="material-symbols-outlined text-[17px]">arrow_forward</span>
      </Link>
    </div>
  )
}