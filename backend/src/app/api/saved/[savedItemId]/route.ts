import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const updateSchema = z.object({
  status: z.string().optional(),
  notes: z.string().optional(),
})

type Params = { params: { savedItemId: string } }

/**
 * PATCH /api/saved/:savedItemId — change status (e.g. Story: Unread ->
 * Reviewed -> Archived) or edit notes. Every change is logged to
 * item_status_history when the status actually changes.
 */
export async function PATCH(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const body = updateSchema.parse(await request.json())

    const { data: existing, error: fetchError } = await supabase
      .from('saved_items')
      .select('status')
      .eq('id', params.savedItemId)
      .single()
    if (fetchError) throw fetchError

    const { data, error } = await supabase
      .from('saved_items')
      .update({ ...(body.status && { status: body.status }), ...(body.notes !== undefined && { notes: body.notes }) })
      .eq('id', params.savedItemId)
      .select()
      .single()

    if (error) throw error

    if (body.status && body.status !== existing.status) {
      await supabase.from('item_status_history').insert({
        saved_item_id: params.savedItemId,
        old_status: existing.status,
        new_status: body.status,
        changed_by: user.id,
      })
    }

    return NextResponse.json({ savedItem: data })
  })
}

/** DELETE /api/saved/:savedItemId — remove from the Saved library (archive action). */
export async function DELETE(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    await requireUser(supabase)
    const { error } = await supabase.from('saved_items').delete().eq('id', params.savedItemId)
    if (error) throw error
    return NextResponse.json({ deleted: true })
  })
}
