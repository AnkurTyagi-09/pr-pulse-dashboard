import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

type Params = { params: { projectId: string; keywordId: string } }

/** DELETE /api/projects/:projectId/keywords/:keywordId */
export async function DELETE(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { error } = await supabase.from('project_keywords').delete().eq('id', params.keywordId).eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ deleted: true })
  })
}
