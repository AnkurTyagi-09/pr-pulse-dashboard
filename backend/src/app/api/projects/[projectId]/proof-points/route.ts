import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const createSchema = z.object({ content: z.string().min(1), isApproved: z.boolean().optional() })
type Params = { params: { projectId: string } }

/** GET/POST /api/projects/:projectId/proof-points — approved facts Creative Lab is allowed to cite. */
export async function GET(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { data, error } = await supabase.from('project_proof_points').select('*').eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ proofPoints: data })
  })
}

export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const body = createSchema.parse(await request.json())
    const { data, error } = await supabase
      .from('project_proof_points')
      .insert({ project_id: params.projectId, content: body.content, is_approved: body.isApproved ?? true })
      .select()
      .single()
    if (error) throw error
    return NextResponse.json({ proofPoint: data }, { status: 201 })
  })
}
