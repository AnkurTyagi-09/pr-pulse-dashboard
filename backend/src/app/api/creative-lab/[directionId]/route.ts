import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const updateSchema = z.object({
  status: z.enum(['draft', 'ready', 'used', 'archived']).optional(),
})

type Params = { params: { directionId: string } }

/** GET /api/creative-lab/:directionId — direction + full version history. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)

    const [directionRes, versionsRes] = await Promise.all([
      supabase.from('pr_directions').select('*').eq('id', params.directionId).single(),
      supabase
        .from('pr_direction_versions')
        .select('*, generation_sources(*)')
        .eq('pr_direction_id', params.directionId)
        .order('version_number', { ascending: false }),
    ])

    if (directionRes.error) throw directionRes.error
    return NextResponse.json({ direction: directionRes.data, versions: versionsRes.data ?? [] })
  })
}

/**
 * PATCH /api/creative-lab/:directionId — status transitions only
 * (draft -> ready -> used -> archived). To regenerate content, call
 * /api/creative-lab/generate again — it always creates a new pr_direction;
 * editing text in place happens by inserting a new pr_direction_version
 * from the client after local edits, not implemented here to keep the
 * server the source of truth for AI-generated content specifically.
 */
export async function PATCH(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = updateSchema.parse(await request.json())

    const { data, error } = await supabase
      .from('pr_directions')
      .update({ ...(body.status && { status: body.status }), updated_at: new Date().toISOString() })
      .eq('id', params.directionId)
      .select()
      .single()

    if (error) throw error
    return NextResponse.json({ direction: data })
  })
}
