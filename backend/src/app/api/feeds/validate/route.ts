import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withErrorHandling } from '@/lib/auth'
import { discoverFeed } from '@/lib/feedDiscovery'

const schema = z.object({ url: z.string().url() })

/**
 * POST /api/feeds/validate — checks a URL resolves to an RSS/Atom feed
 * WITHOUT saving anything. Accepts either a direct feed URL or a normal
 * website URL (e.g. https://economictimes.indiatimes.com/) — the site's
 * feed is auto-discovered from its <link rel="alternate"> tags or common
 * feed paths. Powers the live "Valid RSS feed detected" / spinner state
 * in the Add Source modal.
 */
export async function POST(request: Request) {
  return withErrorHandling(async () => {
    const { url } = schema.parse(await request.json())

    const discovered = await discoverFeed(url)

    if (!discovered) {
      return NextResponse.json({
        valid: false,
        error: 'No RSS or Atom feed could be found for that URL.',
      })
    }

    return NextResponse.json({
      valid: true,
      // The feed we'll actually save — may differ from what the user typed
      // if they entered a website homepage rather than a direct feed URL.
      feedUrl: discovered.feedUrl,
      title: discovered.title,
      itemCount: discovered.itemCount,
    })
  })
}