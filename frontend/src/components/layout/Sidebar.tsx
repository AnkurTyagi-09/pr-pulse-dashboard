import { NavLink } from 'react-router-dom'
import { useAuth } from '../../contexts/AuthContext'

type SidebarProps = {
  isOpen: boolean
  onClose: () => void
}

const navItems = [
  { to: '/', label: 'Dashboard', icon: 'dashboard', end: true },
  { to: '/projects', label: 'Projects', icon: 'folder_shared' },
  { to: '/creative-lab', label: 'Creative Lab', icon: 'experiment' },
  { to: '/saved', label: 'Saved', icon: 'bookmark' },
  { to: '/feeds', label: 'Feeds & Sources', icon: 'rss_feed' },
]

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { user, workspace, signOut } = useAuth()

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
  const secondaryLine = workspace?.name ?? user?.email ?? ''

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'relative mx-3 flex items-center gap-3 rounded-lg px-3.5 py-2.5 transition-colors',
      isActive ? 'bg-[#0B5FFF]/[0.14] text-white' : 'text-white/45 hover:bg-white/[0.04] hover:text-white/85',
    ].join(' ')

  return (
    <>
      <button
        type="button"
        aria-label="Close navigation menu"
        onClick={onClose}
        className={`fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300 md:hidden ${
          isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />

      <aside
        aria-label="Primary navigation"
        className={`fixed left-0 top-0 z-[60] flex h-dvh w-[280px] max-w-[85vw] flex-col overflow-y-auto bg-ink py-6 shadow-2xl transition-transform duration-300 ease-out md:w-[240px] md:max-w-none md:translate-x-0 md:py-8 md:shadow-[12px_0_35px_rgba(6,27,58,0.08)] ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="mb-8 flex items-start justify-between px-6 md:mb-12">
          <div>
            <h1 className="text-[22px] font-bold leading-none tracking-tight text-white">PR Pulse</h1>
            <p className="mt-2 font-label-caps text-label-caps text-white/40">By Repute Labs</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="-mr-2 flex h-9 w-9 items-center justify-center rounded-full text-white/60 transition-colors hover:bg-white/10 hover:text-white md:hidden"
          >
            <span className="material-symbols-outlined text-[22px]">close</span>
          </button>
        </div>

        <nav className="flex-1 space-y-0.5" aria-label="Main menu">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onClose}
              className={navLinkClass}
            >
              {({ isActive }: { isActive: boolean }) => (
                <>
                  {isActive && (
                    <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-[#0B5FFF]" />
                  )}
                  <span className="material-symbols-outlined text-[20px]">{item.icon}</span>
                  <span className="font-body-sm text-body-sm font-medium">{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-8 space-y-1 px-3 md:mt-auto">
          {!user && (
            <NavLink
              to="/login"
              onClick={onClose}
              className="mb-5 block w-full rounded-full bg-[#0B5FFF] py-3 text-center font-body-sm text-body-sm font-semibold text-white transition-colors hover:bg-[#0B5FFF]/85 md:mb-6"
            >
              Early Access
            </NavLink>
          )}

          <NavLink
            to="/settings"
            onClick={onClose}
            className="flex items-center gap-3 rounded-lg px-3.5 py-2 text-white/45 transition-colors hover:bg-white/[0.04] hover:text-white/85"
          >
            <span className="material-symbols-outlined text-[20px]">settings</span>
            <span className="font-body-sm text-body-sm font-medium">Settings</span>
          </NavLink>

          <NavLink
            to="/help"
            onClick={onClose}
            className="flex items-center gap-3 rounded-lg px-3.5 py-2 text-white/45 transition-colors hover:bg-white/[0.04] hover:text-white/85"
          >
            <span className="material-symbols-outlined text-[20px]">help</span>
            <span className="font-body-sm text-body-sm font-medium">Help & Support</span>
          </NavLink>

          {user && (
            <div className="mt-3 flex items-center gap-3 border-t border-white/10 px-3.5 py-4">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0B5FFF] text-sm font-bold text-white">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials
                )}
              </div>
              <div className="min-w-0 flex-1 overflow-hidden">
                <p className="truncate font-body-sm text-body-sm text-white">{displayName}</p>
                <p className="truncate font-metadata text-metadata text-white/40">{secondaryLine}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  signOut()
                }}
                aria-label="Sign out"
                className="shrink-0 rounded-full p-2 text-white/40 transition-colors hover:bg-white/10 hover:text-white"
              >
                <span className="material-symbols-outlined text-[19px]">logout</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  )
}