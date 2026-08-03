import { NextResponse } from 'next/server'
import { createSupabaseServerClient, requireUser, requireWorkspaceRole, withErrorHandling } from '@/lib/auth'

type Params = { params: { opportunityId: string } }

/**
 * POST /api/opportunities/:opportunityId/save
 * Flips the opportunity to 'saved' and creates the corresponding saved_items
 * row (referencing this opportunity, not duplicating its content).
 */
export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)

    const { data: opportunity, error: oppError } = await supabase
      .from('opportunities')
      .update({ status: 'saved', updated_at: new Date().toISOString() })
      .eq('id', params.opportunityId)
      .select('id, project_id, projects(workspace_id)')
      .single()

    if (oppError) throw oppError

    const workspaceId = (opportunity.projects as any)?.workspace_id
    const { data: savedItem, error: savedError } = await supabase
      .from('saved_items')
      .insert({
        workspace_id: workspaceId,
        user_id: user.id,
        project_id: opportunity.project_id,
        item_type: 'opportunity',
        original_record_id: opportunity.id,
        status: 'saved',
      })
      .select()
      .single()

    if (savedError) throw savedError
    return NextResponse.json({ opportunity, savedItem }, { status: 201 })
  })
}
