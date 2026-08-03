import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import TopNav from './TopNav'

export default function AppLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  useEffect(() => {
    if (!isSidebarOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSidebarOpen(false)
    }

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isSidebarOpen])

  return (
    <div className="h-dvh overflow-hidden bg-surface text-ink antialiased">
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      <TopNav onMenuClick={() => setIsSidebarOpen(true)} />

      {/*
        This is the only application content scroller.
        It has a real height between the fixed top navigation and viewport bottom,
        so it works even when html/body/#root uses overflow: hidden.
      */}
      <main className="fixed inset-x-0 bottom-0 top-16 min-w-0 overflow-hidden md:left-[240px]">
        <div
          id="app-scroll-container"
          className="h-full min-w-0 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] [scrollbar-gutter:stable]"
        >
          <Outlet />
        </div>
      </main>
    </div>
  )
}