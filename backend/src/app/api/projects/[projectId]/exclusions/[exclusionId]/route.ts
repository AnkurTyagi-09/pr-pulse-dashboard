import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

type Params = { params: { projectId: string; exclusionId: string } }

export async function DELETE(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { error } = await supabase.from('project_exclusions').delete().eq('id', params.exclusionId).eq('project_id', params.projectId)
    if (error) throw error
    return NextResponse.json({ deleted: true })
  })
}
