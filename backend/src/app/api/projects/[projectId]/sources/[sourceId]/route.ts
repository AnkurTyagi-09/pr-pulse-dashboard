import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

type Params = { params: { projectId: string; sourceId: string } }

/** DELETE /api/projects/:projectId/sources/:sourceId — unassign (does not delete the shared feed_source). */
export async function DELETE(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { error } = await supabase
      .from('project_sources')
      .delete()
      .eq('id', params.sourceId)
      .eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ deleted: true })
  })
}
