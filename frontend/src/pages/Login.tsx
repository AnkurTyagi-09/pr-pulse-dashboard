import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'

const workflowSteps = [
  { icon: 'rss_feed', title: 'Feeds', body: 'Aggregating global media signals in real-time.' },
  { icon: 'analytics', title: 'Tracking', body: 'Monitoring sentiment and reach across platforms.' },
  { icon: 'explore', title: 'Discovery', body: 'Identifying key narratives before they break.' },
  { icon: 'moving', title: 'Direction', body: 'Executive strategy guided by AI intelligence.' },
]

type Mode = 'signin' | 'signup'

export default function Login() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('signin')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)

  const handleGoogleSignIn = async () => {
    setErrorMessage(null)
    setSubmitting(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/` },
      })
      if (error) throw error
      // On success the browser redirects to Google, then back to redirectTo —
      // AuthContext picks up the session from there. Nothing left to do here.
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.')
      setSubmitting(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setErrorMessage(null)
    setSubmitting(true)

    try {
      if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName } },
        })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
      // AuthContext picks up the new session via onAuthStateChange and
      // resolves/creates the workspace — safe to navigate immediately.
      navigate('/')
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-dvh w-full min-w-0 overflow-x-hidden overflow-y-auto bg-surface lg:grid lg:grid-cols-[minmax(320px,42%)_1fr] xl:grid-cols-[minmax(360px,40%)_1fr]">
      <aside className="relative hidden min-h-dvh overflow-hidden bg-ink p-8 lg:flex lg:flex-col lg:justify-between xl:p-12">
        <div
          className="absolute inset-0 z-0"
          style={{ background: 'radial-gradient(circle at 20% 30%, rgba(11,95,255,0.18) 0%, transparent 50%)' }}
        />

        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B5FFF]">
              <span className="material-symbols-outlined text-[20px] text-white">bolt</span>
            </div>
            <div>
              <h1 className="text-[22px] font-bold leading-none tracking-tight text-white">PR Pulse</h1>
              <p className="mt-1.5 font-label-caps text-label-caps text-white/40">By Repute Labs</p>
            </div>
          </div>
          <p className="mt-10 max-w-xs font-section-header text-section-header leading-relaxed text-white">
            AI-assisted PR workflow, built simply.
          </p>
          <div aria-hidden="true" className="mt-6 flex items-end gap-1 opacity-40">
            {[5, 9, 4, 13, 7, 15, 6, 10, 5, 12].map((h, i) => (
              <span
                key={i}
                className="w-1 rounded-full bg-[#2F73FF] motion-safe:animate-pulse"
                style={{ height: h, animationDelay: `${i * 90}ms`, animationDuration: '2.4s' }}
              />
            ))}
          </div>
        </div>

        <div className="relative z-10 my-10 flex flex-col gap-4 xl:gap-6">
          {workflowSteps.map((step, index) => (
            <div key={step.title}>
              <div className="group flex items-start gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors group-hover:bg-[#0B5FFF]">
                  <span className="material-symbols-outlined text-[19px]">{step.icon}</span>
                </div>
                <div className="min-w-0">
                  <p className="font-body-md font-medium text-white">{step.title}</p>
                  <p className="mt-0.5 break-words font-metadata text-metadata text-white/50">{step.body}</p>
                </div>
              </div>
              {index < workflowSteps.length - 1 && <div className="ml-5 mt-1 h-6 w-px bg-white/10 xl:h-8" />}
            </div>
          ))}
        </div>

        <p className="relative z-10 font-metadata text-metadata text-white/40">
          © 2024 Repute Labs. All rights reserved.
        </p>
      </aside>

      <main className="flex min-h-dvh min-w-0 items-start justify-center bg-canvas px-4 py-6 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-10 lg:items-center lg:px-10 lg:py-12 xl:px-16">
        <div className="w-full max-w-[440px] min-w-0">
          <div className="mb-8 flex items-center gap-3 sm:mb-10 lg:hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink">
              <span className="material-symbols-outlined text-[17px] text-white">bolt</span>
            </div>
            <div>
              <h1 className="font-section-header text-section-header font-bold text-ink">PR Pulse</h1>
              <p className="mt-0.5 font-label-caps text-[10px] text-slate">By Repute Labs</p>
            </div>
          </div>

          <div className="mb-8 grid w-full grid-cols-2 gap-1 rounded-full bg-surface-container-low p-1 sm:mb-10">
            <button
              type="button"
              onClick={() => setMode('signin')}
              className={`min-w-0 rounded-full px-3 py-2.5 font-body-sm text-body-sm font-semibold transition-colors sm:px-5 ${
                mode === 'signin' ? 'bg-ink text-white' : 'text-slate hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={`min-w-0 rounded-full px-3 py-2.5 font-body-sm text-body-sm font-semibold transition-colors sm:px-5 ${
                mode === 'signup' ? 'bg-ink text-white' : 'text-slate hover:text-ink'
              }`}
            >
              Create Account
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={submitting}
            className="mb-7 flex h-12 w-full min-w-0 items-center justify-center gap-3 rounded-full bg-surface-container-low px-4 transition-all duration-200 hover:-translate-y-px hover:bg-surface-container active:scale-[0.98] disabled:opacity-60 motion-reduce:transform-none sm:mb-8"
          >
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            <span className="min-w-0 break-words text-center font-body-sm font-medium text-ink">
              Continue with Google
            </span>
          </button>

          <div className="relative mb-7 flex items-center justify-center sm:mb-8">
            <div className="h-px w-full bg-border" />
            <span className="absolute bg-canvas px-4 font-label-caps text-label-caps text-slate">or email</span>
          </div>

          <form className="space-y-5 sm:space-y-6" onSubmit={handleSubmit}>
            {errorMessage && (
              <div className="rounded-xl bg-error/10 px-4 py-3 text-body-sm font-body-sm text-error" role="alert">
                {errorMessage}
              </div>
            )}
            {mode === 'signup' && (
              <div>
                <label className="mb-2 block font-label-caps text-label-caps text-slate" htmlFor="fullName">
                  Name
                </label>
                <input
                  id="fullName"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="h-12 w-full min-w-0 rounded-xl bg-surface-container-low px-4 text-body-sm text-ink outline-none transition-all placeholder:text-slate/50 focus:ring-2 focus:ring-[#0B5FFF]/30"
                  placeholder="Alexander Hamilton"
                  type="text"
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <label className="mb-2 block font-label-caps text-label-caps text-slate" htmlFor="email">
                Work Email
              </label>
              <input
                id="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-12 w-full min-w-0 rounded-xl bg-surface-container-low px-4 text-body-sm text-ink outline-none transition-all placeholder:text-slate/50 focus:ring-2 focus:ring-[#0B5FFF]/30"
                placeholder="alex@reputelabs.com"
                type="email"
                inputMode="email"
                autoComplete="email"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <label className="font-label-caps text-label-caps text-slate" htmlFor="password">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    className="shrink-0 font-label-caps text-[10px] text-[#0B5FFF] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="h-12 w-full min-w-0 rounded-xl bg-surface-container-low px-4 pr-12 text-body-sm text-ink outline-none transition-all placeholder:text-slate/50 focus:ring-2 focus:ring-[#0B5FFF]/30"
                  placeholder="••••••••"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-2 text-slate transition-colors hover:bg-surface-container hover:text-ink"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            <label className="flex w-fit cursor-pointer items-center gap-2.5">
              <input
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
                className="h-4 w-4 rounded accent-[#0B5FFF]"
                type="checkbox"
              />
              <span className="select-none font-metadata text-metadata text-slate">Remember me</span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 font-body-sm font-semibold text-white transition-all duration-200 hover:-translate-y-px hover:bg-[#0B5FFF] hover:shadow-[0_10px_24px_-8px_rgba(11,95,255,0.5)] active:scale-[0.98] disabled:opacity-70 motion-reduce:transform-none"
            >
              {submitting ? (
                <>
                  <span className="material-symbols-outlined animate-spin text-[18px]">sync</span>
                  Validating...
                </>
              ) : mode === 'signup' ? (
                'Create Pulse Account'
              ) : (
                'Enter PR Pulse'
              )}
            </button>
          </form>

          <p className="mt-8 break-words text-center font-metadata text-metadata text-slate/70 sm:mt-10">
            By continuing, you agree to our{' '}
            <a className="underline hover:text-ink" href="#">
              Terms of Service
            </a>{' '}
            and{' '}
            <a className="underline hover:text-ink" href="#">
              Privacy Policy
            </a>
            .
          </p>
        </div>
      </main>
    </div>
  )
}