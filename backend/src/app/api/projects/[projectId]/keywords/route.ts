import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'
import { updateMonitoringStatus } from '@/lib/projects/updateMonitoringStatus'

const createSchema = z.object({ keyword: z.string().min(1).max(100), weight: z.number().int().min(1).max(10).optional() })

type Params = { params: { projectId: string } }

/** GET /api/projects/:projectId/keywords — positive keywords that make a story match. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { data, error } = await supabase.from('project_keywords').select('*').eq('project_id', params.projectId).order('created_at')
    if (error) throw error
    return NextResponse.json({ keywords: data })
  })
}

/** POST /api/projects/:projectId/keywords — add one keyword. */
export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = createSchema.parse(await request.json())
    const { data, error } = await supabase
      .from('project_keywords')
      .insert({ project_id: params.projectId, keyword: body.keyword, weight: body.weight ?? 1 })
      .select()
      .single()

    if (error) {
      // Postgres unique_violation — this keyword already exists for this project
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'This keyword is already added to the project.' },
          { status: 409 },
        )
      }
      throw error
    }

    await updateMonitoringStatus(supabase, params.projectId)
    return NextResponse.json({ keyword: data }, { status: 201 })
  })
}