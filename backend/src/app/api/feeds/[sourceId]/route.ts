import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const updateSchema = z.object({
  status: z.enum(['active', 'paused', 'error']).optional(),
  syncFrequencyMinutes: z.number().int().min(5).optional(),
})

type Params = { params: { sourceId: string } }

/** PATCH /api/feeds/:sourceId — enable/pause a source or change its polling frequency. */
export async function PATCH(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = updateSchema.parse(await request.json())

    const { data, error } = await supabase
      .from('feed_sources')
      .update({
        ...(body.status && { status: body.status }),
        ...(body.syncFrequencyMinutes && { sync_frequency_minutes: body.syncFrequencyMinutes }),
      })
      .eq('id', params.sourceId)
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ source: data })
  })
}

/** DELETE /api/feeds/:sourceId — removes the feed entirely (cascades to project_sources). */
export async function DELETE(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { error } = await supabase.from('feed_sources').delete().eq('id', params.sourceId)
    if (error) throw error
    return NextResponse.json({ deleted: true })
  })
}
