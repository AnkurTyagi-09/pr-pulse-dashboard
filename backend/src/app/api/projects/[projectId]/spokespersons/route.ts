import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const createSchema = z.object({
  name: z.string().min(1).max(150),
  title: z.string().optional(),
  bio: z.string().optional(),
  isApproved: z.boolean().optional(),
})
type Params = { params: { projectId: string } }

/** GET/POST /api/projects/:projectId/spokespersons — approved spokespeople, fed into Creative Lab. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { data, error } = await supabase.from('project_spokespersons').select('*').eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ spokespersons: data })
  })
}

export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = createSchema.parse(await request.json())
    const { data, error } = await supabase
      .from('project_spokespersons')
      .insert({
        project_id: params.projectId,
        name: body.name,
        title: body.title,
        bio: body.bio,
        is_approved: body.isApproved ?? true,
      })
      .select()
      .single()
    if (error) throw error
    return NextResponse.json({ spokesperson: data }, { status: 201 })
  })
}
