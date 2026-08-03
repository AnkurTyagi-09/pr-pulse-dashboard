import { NextResponse } from 'next/server'
import { z } from 'zod'
import { createSupabaseServerClient, requireUser, withErrorHandling } from '@/lib/auth'

const schema = z.object({ feedback: z.enum(['relevant', 'not_relevant']) })
type Params = { params: { opportunityId: string } }

/**
 * POST /api/opportunities/:opportunityId/feedback
 * The thumbs up/down "Relevant / Not relevant" buttons. This is the
 * feedback loop the spec says should improve future matching — a
 * consistent stream of "not_relevant" on a keyword is a signal to review
 * that keyword's weight or add an exclusion.
 */
export async function POST(request: Request, { params }: Params) {
  return withErrorHandling(async () => {
    const supabase = createSupabaseServerClient(request)
    const user = await requireUser(supabase)
    const body = schema.parse(await request.json())

    const { data, error } = await supabase
      .from('opportunity_feedback')
      .upsert(
        { opportunity_id: params.opportunityId, user_id: user.id, feedback: body.feedback },
        { onConflict: 'opportunity_id,user_id' },
      )
      .select()
      .single()

    if (error) throw error

    if (body.feedback === 'not_relevant') {
      await supabase.from('opportunities').update({ status: 'dismissed' }).eq('id', params.opportunityId)
    }

    return NextResponse.json({ feedback: data })
  })
}
