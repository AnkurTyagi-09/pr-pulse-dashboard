import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'
import { createSupabaseAdminClient } from '@/lib/supabase/admin'

/**
 * DELETE /api/settings/account
 * Permanently deletes the caller's own account. The frontend is
 * responsible for getting explicit confirmation (typed "DELETE" phrase)
 * before ever calling this — the backend trusts the caller once
 * authenticated.
 *
 * Uses the service-role admin client because removing an auth.users row
 * requires admin privileges the normal RLS-scoped client doesn't have.
 *
 * CAVEAT: this removes the user's own preferences and workspace
 * membership, then the auth user itself. If this user is the sole owner
 * of a workspace, that workspace and its projects are intentionally left
 * behind — deciding whether to cascade-delete or transfer ownership is a
 * product decision that needs its own review before relying on this in
 * production.
 */
export async function DELETE(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)

    await supabase.from('user_preferences').delete().eq('user_id', user.id)
    await supabase.from('workspace_members').delete().eq('user_id', user.id)

    const admin = createSupabaseAdminClient()
    const { error } = await admin.auth.admin.deleteUser(user.id)
    if (error) throw error

    return NextResponse.json({ deleted: true })
  })
}