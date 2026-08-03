import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const bodySchema = z.object({
  workspaceName: z.string().min(2).max(100),
})

function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') +
    '-' +
    Math.random().toString(36).slice(2, 7)
  )
}

/**
 * POST /api/workspace/bootstrap
 * Call this right after a user's first successful sign-up (or first login
 * if they have no workspace yet). Creates: workspace, owner membership,
 * default workspace_settings, default subscription_limits, and default
 * user_preferences. Idempotent — if the user already has a workspace, it
 * returns that instead of creating a new one.
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)

    const { data: existing } = await supabase
      .from('workspace_members')
      .select('workspace_id, workspaces(*)')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle()

    if (existing) {
      return NextResponse.json({ workspace: existing.workspaces, alreadyExisted: true })
    }

    const { workspaceName } = bodySchema.parse(await request.json())

    const { data: workspace, error: workspaceError } = await supabase
      .from('workspaces')
      .insert({ name: workspaceName, slug: slugify(workspaceName), created_by: user.id })
      .select()
      .single()

    if (workspaceError) throw workspaceError

    const { error: memberError } = await supabase
      .from('workspace_members')
      .insert({ workspace_id: workspace.id, user_id: user.id, role: 'owner' })

    if (memberError) throw memberError

    await Promise.all([
      supabase.from('workspace_settings').insert({ workspace_id: workspace.id }),
      supabase.from('subscription_limits').insert({ workspace_id: workspace.id }),
      supabase
        .from('user_preferences')
        .upsert({ user_id: user.id }, { onConflict: 'user_id' }),
    ])

    return NextResponse.json({ workspace, alreadyExisted: false }, { status: 201 })
  })
}
