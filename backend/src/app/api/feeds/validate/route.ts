import { NextResponse } from 'next/server'
import { z } from 'zod'
import Parser from 'rss-parser'
import { withErrorHandling } from '@/lib/auth'

const schema = z.object({ url: z.string().url() })

/**
 * POST /api/feeds/validate — checks a URL parses as RSS/Atom WITHOUT
 * saving anything. Powers the live "Valid RSS feed detected" / spinner
 * state in the Add Source modal.
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const { url } = schema.parse(await request.json())
    const parser = new Parser()

    try {
      const feed = await parser.parseURL(url)
      return NextResponse.json({
        valid: true,
        title: feed.title ?? null,
        itemCount: feed.items?.length ?? 0,
      })
    } catch {
      return NextResponse.json({ valid: false })
    }
  })
}
