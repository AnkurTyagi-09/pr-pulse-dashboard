import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from './supabase/server'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Returns the authenticated user or throws a 401 ApiError. */
export async function requireUser(supabase: SupabaseClient) {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser()

  if (error || !user) {
    throw new ApiError(401, 'Not authenticated')
  }
  return user
}

/**
 * Confirms the current user belongs to the given workspace and returns
 * their role. RLS already prevents cross-workspace data leaks at the query
 * level — this is for routes that need to make an explicit decision
 * (e.g. "only owners/admins can change workspace_settings").
 */
export async function requireWorkspaceRole(
  supabase: SupabaseClient,
  workspaceId: string,
  allowedRoles: Array<'owner' | 'admin' | 'member'> = ['owner', 'admin', 'member'],
) {
  const user = await requireUser(supabase)

  const { data, error } = await supabase
    .from('workspace_members')
    .select('role')
    .eq('workspace_id', workspaceId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (error || !data) {
    throw new ApiError(403, 'Not a member of this workspace')
  }
  if (!allowedRoles.includes(data.role)) {
    throw new ApiError(403, `Requires one of: ${allowedRoles.join(', ')}`)
  }

  return { user, role: data.role as 'owner' | 'admin' | 'member' }
}

/** Wraps a route handler body so ApiError instances become proper HTTP responses. */
export async function withErrorHandling(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status })
    }
    console.error(err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export { createSupabaseServerClient }
