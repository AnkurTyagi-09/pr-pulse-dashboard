import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabaseClient'
import { api } from '../lib/api'

type Workspace = {
  id: string
  name: string
  slug: string
}

type AuthContextValue = {
  session: Session | null
  user: User | null
  workspace: Workspace | null
  loading: boolean
  workspaceError: string | null
  signOut: () => Promise<void>
  refreshUser: () => Promise<void>
  refreshWorkspace: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [loading, setLoading] = useState(true)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return

        if (error) {
          console.error('Failed to restore Supabase session:', error)
          setSession(null)
          setLoading(false)
          return
        }

        setSession(data.session)

        if (!data.session) {
          setLoading(false)
        }
      })
      .catch((error) => {
        if (!active) return
        console.error('Unexpected session restore error:', error)
        setSession(null)
        setLoading(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return
      setSession(nextSession)

      if (!nextSession) {
        setWorkspace(null)
        setWorkspaceError(null)
        setLoading(false)
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const bootstrapWorkspace = useCallback(async () => {
    if (!session?.user) {
      setWorkspace(null)
      setWorkspaceError(null)
      setLoading(false)
      return
    }

    setLoading(true)
    setWorkspaceError(null)

    try {
      const response = await api.post<{ workspace: Workspace }>(
        '/api/workspace/bootstrap',
        {
          workspaceName: `${session.user.email?.split('@')[0] ?? 'My'}'s Workspace`,
        },
      )

      if (!response?.workspace?.id) {
        throw new Error('Workspace bootstrap returned no workspace.')
      }

      setWorkspace(response.workspace)
    } catch (error) {
      console.error('Failed to resolve workspace:', error)
      setWorkspace(null)
      setWorkspaceError(
        error instanceof Error ? error.message : 'Unable to load your workspace.',
      )
    } finally {
      setLoading(false)
    }
  }, [session?.user?.id, session?.access_token])

  useEffect(() => {
    void bootstrapWorkspace()
  }, [bootstrapWorkspace])

  const signOut = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) throw error

    setSession(null)
    setWorkspace(null)
    setWorkspaceError(null)
  }

  const refreshUser = async () => {
    const { data, error } = await supabase.auth.refreshSession()
    if (error) throw error
    setSession(data.session)
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        workspace,
        loading,
        workspaceError,
        signOut,
        refreshUser,
        refreshWorkspace: bootstrapWorkspace,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }

  return context
}
