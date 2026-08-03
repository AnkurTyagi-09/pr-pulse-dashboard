import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireWorkspaceRole, withErrorHandling, ApiError } from '@/lib/auth'

const updateSchema = z.object({
  workspaceId: z.string().uuid(),
  feedCollectionFrequencyMinutes: z.number().int().min(5).optional(),
  aiUsageLimitPerWeek: z.number().int().min(0).optional(),
  dataRetentionDays: z.number().int().min(1).optional(),
})

/** GET /api/settings/workspace?workspaceId=... — any member can view. */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const { searchParams } = new URL(request.url)
    const workspaceId = searchParams.get('workspaceId')
    if (!workspaceId) throw new ApiError(400, 'workspaceId is required')

    await requireWorkspaceRole(supabase, workspaceId, ['owner', 'admin', 'member'])

    const [{ data: settings }, { data: limits }] = await Promise.all([
      supabase.from('workspace_settings').select('*').eq('workspace_id', workspaceId).maybeSingle(),
      supabase.from('subscription_limits').select('*').eq('workspace_id', workspaceId).maybeSingle(),
    ])

    return NextResponse.json({ settings, limits })
  })
}

/**
 * PATCH /api/settings/workspace — owners/admins only. This is what governs
 * `feed_sync_logs` polling cadence and the Creative Lab weekly cap — the
 * backend enforces both regardless of what the UI shows.
 */
export async function PATCH(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const body = updateSchema.parse(await request.json())
    const { user } = await requireWorkspaceRole(supabase, body.workspaceId, ['owner', 'admin'])

    const { data: before } = await supabase
      .from('workspace_settings')
      .select('*')
      .eq('workspace_id', body.workspaceId)
      .maybeSingle()

    const { data, error } = await supabase
      .from('workspace_settings')
      .upsert(
        {
          workspace_id: body.workspaceId,
          ...(body.feedCollectionFrequencyMinutes && {
            feed_collection_frequency_minutes: body.feedCollectionFrequencyMinutes,
          }),
          ...(body.aiUsageLimitPerWeek !== undefined && { ai_usage_limit_per_week: body.aiUsageLimitPerWeek }),
          ...(body.dataRetentionDays && { data_retention_days: body.dataRetentionDays }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'workspace_id' },
      )
      .select()
      .single()

    if (error) throw error

    await supabase.from('settings_audit_logs').insert({
      workspace_id: body.workspaceId,
      user_id: user.id,
      setting_key: 'workspace_settings',
      old_value: before ?? null,
      new_value: data,
    })

    return NextResponse.json({ settings: data })
  })
}
