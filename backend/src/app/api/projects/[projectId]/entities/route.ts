import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const createSchema = z.object({ name: z.string().min(1).max(150), type: z.enum(['client', 'competitor']) })
type Params = { params: { projectId: string } }

/** GET /api/projects/:projectId/entities — client + competitor names tracked for this project. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { data, error } = await supabase.from('project_entities').select('*').eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ entities: data })
  })
}

export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = createSchema.parse(await request.json())
    const { data, error } = await supabase
      .from('project_entities')
      .insert({ project_id: params.projectId, name: body.name, type: body.type })
      .select()
      .single()
    if (error) throw error
    return NextResponse.json({ entity: data }, { status: 201 })
  })
}
