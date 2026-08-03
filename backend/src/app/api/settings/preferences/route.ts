import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const updateSchema = z.object({
  defaultDashboardPeriod: z.enum(['24h', '7d', '30d', 'qtd']).optional(),
  timezone: z.string().optional(),
  notificationPrefs: z.record(z.unknown()).optional(),
  displayPrefs: z.record(z.unknown()).optional(),
})

/** GET /api/settings/preferences — the current user's personal settings. */
export async function GET(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw error
    return NextResponse.json({ preferences: data })
  })
}

/** PATCH /api/settings/preferences — update timezone, default period, notification/display prefs. */
export async function PATCH(request: Request) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const body = updateSchema.parse(await request.json())

    const { data, error } = await supabase
      .from('user_preferences')
      .upsert(
        {
          user_id: user.id,
          ...(body.defaultDashboardPeriod && { default_dashboard_period: body.defaultDashboardPeriod }),
          ...(body.timezone && { timezone: body.timezone }),
          ...(body.notificationPrefs && { notification_prefs: body.notificationPrefs }),
          ...(body.displayPrefs && { display_prefs: body.displayPrefs }),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' },
      )
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ preferences: data })
  })
}
