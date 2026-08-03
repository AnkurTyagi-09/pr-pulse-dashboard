import { Routes, Route } from 'react-router-dom'
import AppLayout from './components/layout/AppLayout'
import Dashboard from './pages/Dashboard'
import Projects from './pages/Projects'
import CreativeLab from './pages/CreativeLab'
import Saved from './pages/Saved'
import FeedsSources from './pages/FeedsSources'
import Settings from './pages/Settings'
import HelpSupport from './pages/HelpSupport'
import Login from './pages/Login'

export default function App() {
  return (
    <Routes>
      {/* Standalone route — full-screen auth layout, no sidebar/topnav */}
      <Route path="/login" element={<Login />} />

      <Route element={<AppLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/creative-lab" element={<CreativeLab />} />
        <Route path="/saved" element={<Saved />} />
        <Route path="/feeds" element={<FeedsSources />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/help" element={<HelpSupport />} />
      </Route>
    </Routes>
  )
}