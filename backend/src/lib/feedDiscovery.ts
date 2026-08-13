import Parser from 'rss-parser'

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
}

const FETCH_TIMEOUT_MS = 8000

const parser = new Parser({
  headers: FETCH_HEADERS,
  timeout: FETCH_TIMEOUT_MS,
})

export type DiscoveredFeed = {
  /** The actual feed URL to store & sync — may differ from the URL the user typed. */
  feedUrl: string
  title: string | null
  itemCount: number
}

const FEED_LINK_TYPES = new Set([
  'application/rss+xml',
  'application/atom+xml',
  'application/x.atom+xml',
  'application/x-atom+xml',
])

/**
 * Common feed locations to try as a last resort when a site doesn't
 * advertise its feed via a <link> tag (older/CMS-specific setups).
 */
const COMMON_FEED_PATHS = [
  '/feed',
  '/feed/',
  '/feeds/posts/default', // Blogger
  '/rss',
  '/rss.xml',
  '/rss/feed',
  '/feed.xml',
  '/atom.xml',
  '/index.xml',
  // Times Internet network (Economic Times, Times of India, etc.) uses a
  // .cms-suffixed pattern instead of /rss.xml and doesn't advertise a
  // <link rel="alternate"> tag on its homepage.
  '/rssfeedstopstories.cms',
  '/rssfeeds/topstories.cms',
]

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/** Pulls <link rel="alternate" type="application/rss+xml|atom+xml" href="..."> out of raw HTML. */
function extractFeedLinksFromHtml(html: string, baseUrl: string): string[] {
  const links: string[] = []
  const linkTagRegex = /<link\b[^>]*>/gi
  const tags = html.match(linkTagRegex) ?? []

  for (const tag of tags) {
    const relMatch = tag.match(/rel=["']([^"']+)["']/i)
    const typeMatch = tag.match(/type=["']([^"']+)["']/i)
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i)

    if (!hrefMatch) continue

    const rel = relMatch?.[1]?.toLowerCase() ?? ''
    const type = typeMatch?.[1]?.toLowerCase() ?? ''

    if (rel !== 'alternate') continue
    if (!FEED_LINK_TYPES.has(type)) continue

    try {
      links.push(new URL(hrefMatch[1], baseUrl).toString())
    } catch {
      // Malformed href — skip it.
    }
  }

  // De-duplicate while preserving order.
  return Array.from(new Set(links))
}

async function tryParseFeed(url: string): Promise<DiscoveredFeed | null> {
  try {
    const feed = await parser.parseURL(url)
    return {
      feedUrl: url,
      title: feed.title ?? null,
      itemCount: feed.items?.length ?? 0,
    }
  } catch {
    return null
  }
}

/**
 * Resolves ANY user-supplied URL — a direct RSS/Atom feed, OR a regular
 * website URL like `https://economictimes.indiatimes.com/` — to an actual,
 * parseable feed.
 *
 * Resolution order:
 *   1. Try the URL as-is (it might already be a feed).
 *   2. Fetch the page's HTML and look for <link rel="alternate"> feed tags.
 *   3. Try a list of common feed paths on the same origin.
 *
 * Returns null if no feed could be found anywhere.
 */
export async function discoverFeed(inputUrl: string): Promise<DiscoveredFeed | null> {
  // 1. Maybe it's already a feed.
  const direct = await tryParseFeed(inputUrl)
  if (direct) return direct

  // 2. Fetch the HTML and look for declared feed links.
  let html: string | null = null

  const response = await fetchWithTimeout(inputUrl, {
    headers: FETCH_HEADERS,
    redirect: 'follow',
  })

  if (response?.ok) {
    const contentType = response.headers.get('content-type') ?? ''
    // If the server itself claims this is a feed, trust tryParseFeed's
    // earlier failure (bad/partial XML) rather than treating it as HTML.
    if (contentType.includes('html') || contentType.includes('xml') || contentType === '') {
      html = await response.text()
    }
  }

  if (html) {
    const candidateLinks = extractFeedLinksFromHtml(html, inputUrl)

    for (const candidate of candidateLinks) {
      const found = await tryParseFeed(candidate)
      if (found) return found
    }
  }

  // 3. Fall back to common feed paths on the same origin.
  let origin: string
  try {
    origin = new URL(inputUrl).origin
  } catch {
    return null
  }

  for (const path of COMMON_FEED_PATHS) {
    const found = await tryParseFeed(`${origin}${path}`)
    if (found) return found
  }

  return null
}