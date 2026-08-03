import { NextRequest, NextResponse } from 'next/server'
import { createSupabaseServerClient } from '@/lib/supabase/server'

type RouteContext = {
  params: {
    matchId: string
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const supabase = createSupabaseServerClient(request)

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser()

    if (userError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const matchId = params.matchId

    if (!matchId) {
      return NextResponse.json(
        { error: 'A match ID is required.' },
        { status: 400 },
      )
    }

    const { data: match, error: matchError } = await supabase
      .from('article_matches')
      .select(
        `
          id,
          project_id,
          matched_keywords,
          relevance_score,
          articles (
            headline,
            publication
          )
        `,
      )
      .eq('id', matchId)
      .single()

    if (matchError || !match) {
      return NextResponse.json(
        { error: 'Keyword match not found or access denied.' },
        { status: 404 },
      )
    }

    if (
      !Array.isArray(match.matched_keywords) ||
      match.matched_keywords.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            'This story has no matched project keywords and cannot be used in Creative Lab.',
        },
        { status: 400 },
      )
    }

    const articleRelation = Array.isArray(match.articles)
      ? match.articles[0]
      : match.articles

    const whyItMatters = [
      `Selected from Creative Lab with a relevance score of ${match.relevance_score}%.`,
      `Matched keywords: ${match.matched_keywords.join(', ')}.`,
      articleRelation?.publication
        ? `Source: ${articleRelation.publication}.`
        : null,
    ]
      .filter(Boolean)
      .join(' ')

    const { data: opportunity, error: opportunityError } = await supabase
      .from('opportunities')
      .upsert(
        {
          article_match_id: match.id,
          project_id: match.project_id,
          status: 'developing',
          why_it_matters: whyItMatters,
          pr_opportunity_note:
            'Automatically promoted from a keyword-matched Creative Lab story.',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'article_match_id' },
      )
      .select('id, article_match_id, project_id, status')
      .single()

    if (opportunityError || !opportunity) {
      console.error('Failed to promote article match:', opportunityError)
      return NextResponse.json(
        { error: 'Unable to prepare this story for Creative Lab.' },
        { status: 500 },
      )
    }

    return NextResponse.json({ opportunity })
  } catch (error) {
    console.error('Unexpected match promotion error:', error)
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 },
    )
  }
}