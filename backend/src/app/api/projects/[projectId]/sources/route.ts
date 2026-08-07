import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'
import { updateMonitoringStatus } from '@/lib/projects/updateMonitoringStatus'

const assignSchema = z.object({ feedSourceId: z.string().uuid() })
type Params = { params: { projectId: string } }

/** GET /api/projects/:projectId/sources — feeds currently assigned to this project. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { data, error } = await supabase
      .from('project_sources')
      .select('*, feed_sources(*)')
      .eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ sources: data })
  })
}

/**
 * POST /api/projects/:projectId/sources — assign an existing feed_source
 * (from /api/feeds) to this project. The same feed can be assigned to many
 * projects — it's stored once in feed_sources.
 */
export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = assignSchema.parse(await request.json())

    const { data, error } = await supabase
      .from('project_sources')
      .insert({ project_id: params.projectId, feed_source_id: body.feedSourceId })
      .select('*, feed_sources(*)')
      .single()

    if (error) throw error
    await updateMonitoringStatus(supabase, params.projectId)
    return NextResponse.json({ source: data }, { status: 201 })
  })
}
