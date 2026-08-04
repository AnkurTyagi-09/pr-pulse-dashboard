import { NavLink } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

type TopNavProps = {
  onMenuClick: () => void
}

export default function TopNav({ onMenuClick }: TopNavProps) {
  const { user, workspace, loading } = useAuth()

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) || user?.email?.split('@')[0] || 'Account'
  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'U'

  return (
    <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center gap-3 border-b border-black/5 bg-canvas/95 px-3 backdrop-blur-md sm:px-5 md:left-[240px] md:px-8">
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="Open navigation menu"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink/70 transition-colors hover:bg-surface-container-low hover:text-[#0B5FFF] md:hidden"
      >
        <span className="material-symbols-outlined text-[24px]">menu</span>
      </button>

      <div className="min-w-0 flex-1">
        <div className="relative w-full sm:max-w-md">
          <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-[19px] text-slate/60">
            search
          </span>
          <input
            className="w-full rounded-full bg-surface-container-low py-2.5 pl-10 pr-3 font-body-sm text-body-sm placeholder:text-slate/60 focus:outline-none focus:ring-2 focus:ring-[#0B5FFF]/30 sm:pl-11 sm:pr-4"
            placeholder="Search PR Pulse..."
            aria-label="Search signals, keywords, or projects"
            type="search"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-4 lg:gap-6">
        {workspace && (
          <div className="hidden items-center gap-2 font-metadata text-metadata text-slate lg:flex">
            <span
              className={`h-1.5 w-1.5 rounded-full ${loading ? 'bg-slate/40' : 'bg-semantic-saved'}`}
            />
            <span className="max-w-[160px] truncate">{workspace.name}</span>
          </div>
        )}

        <button
          type="button"
          aria-label="View notifications"
          className="flex h-10 w-10 items-center justify-center rounded-full text-ink/70 transition-colors hover:bg-surface-container-low hover:text-[#0B5FFF]"
        >
          <span className="material-symbols-outlined text-[22px]">notifications</span>
        </button>

        {user ? (
          <NavLink
            to="/settings"
            aria-label="Account settings"
            className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-[#0B5FFF] ring-1 ring-black/5"
          >
            {avatarUrl ? (
              <img className="h-full w-full object-cover" alt={displayName} src={avatarUrl} />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-xs font-bold text-white">
                {initials}
              </span>
            )}
          </NavLink>
        ) : (
          <div
            className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-surface-container-low ring-1 ring-black/5"
            aria-hidden="true"
          />
        )}
      </div>
    </header>
  )
}