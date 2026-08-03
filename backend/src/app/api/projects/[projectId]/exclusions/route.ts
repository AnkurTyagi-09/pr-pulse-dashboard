import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const createSchema = z.object({ keyword: z.string().min(1).max(100) })
type Params = { params: { projectId: string } }

/** GET /api/projects/:projectId/exclusions — terms that suppress an otherwise-matching story. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { data, error } = await supabase.from('project_exclusions').select('*').eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ exclusions: data })
  })
}

export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = createSchema.parse(await request.json())
    const { data, error } = await supabase
      .from('project_exclusions')
      .insert({ project_id: params.projectId, keyword: body.keyword })
      .select()
      .single()
    if (error) throw error
    return NextResponse.json({ exclusion: data }, { status: 201 })
  })
}
