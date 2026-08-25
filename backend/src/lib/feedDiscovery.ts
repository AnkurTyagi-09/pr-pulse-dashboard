import Parser from 'rss-parser'

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
}

// Keep validation responsive. A slow/unreachable publisher should not hold
// the Add Source modal for 8-10 seconds per candidate.
const FETCH_TIMEOUT_MS = 4000

const parser = new Parser({
  headers: FETCH_HEADERS,
  timeout: FETCH_TIMEOUT_MS,
})

export type DiscoveredFeed = {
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

const COMMON_FEED_PATHS = [
  '/feed',
  '/feed/',
  '/feeds/posts/default',
  '/rss',
  '/rss.xml',
  '/rss/feed',
  '/feed.xml',
  '/atom.xml',
  '/index.xml',
  '/rssfeedstopstories.cms',
  '/rssfeeds/topstories.cms',
]

function looksLikeDirectFeed(url: string) {
  try {
    const { pathname } = new URL(url)
    return (
      /(?:^|\/)(?:rss|feed|atom)(?:\/|$)/i.test(pathname) ||
      /\.(?:rss|xml|atom)$/i.test(pathname) ||
      /rssfeeds?.*\.cms$/i.test(pathname)
    )
  } catch {
    return false
  }
}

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

function extractFeedLinksFromHtml(html: string, baseUrl: string): string[] {
  const links: string[] = []
  const tags = html.match(/<link\b[^>]*>/gi) ?? []

  for (const tag of tags) {
    const relMatch = tag.match(/rel=["']([^"']+)["']/i)
    const typeMatch = tag.match(/type=["']([^"']+)["']/i)
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i)

    if (!hrefMatch) continue

    const rel = relMatch?.[1]?.toLowerCase() ?? ''
    const type = typeMatch?.[1]?.toLowerCase() ?? ''

    if (rel !== 'alternate' || !FEED_LINK_TYPES.has(type)) continue

    try {
      links.push(new URL(hrefMatch[1], baseUrl).toString())
    } catch {
      // Ignore malformed links.
    }
  }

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

async function firstWorkingFeed(urls: string[]) {
  // Run candidates together instead of waiting up to 4s for every path
  // one-by-one. Preserve candidate priority when choosing the result.
  const results = await Promise.all(urls.map((url) => tryParseFeed(url)))
  return results.find((result) => result !== null) ?? null
}

export async function discoverFeed(inputUrl: string): Promise<DiscoveredFeed | null> {
  let parsedInput: URL

  try {
    parsedInput = new URL(inputUrl)
  } catch {
    return null
  }

  // Direct RSS/Atom URLs are the common path for the preset source list.
  // Validate them immediately.
  if (looksLikeDirectFeed(inputUrl)) {
    const direct = await tryParseFeed(inputUrl)
    if (direct) return direct
  }

  // For a normal website, fetch HTML first. This avoids making rss-parser
  // spend a full timeout trying to parse an ordinary homepage as XML.
  const response = await fetchWithTimeout(inputUrl, {
    headers: FETCH_HEADERS,
    redirect: 'follow',
  })

  if (response?.ok) {
    const contentType = (response.headers.get('content-type') ?? '').toLowerCase()

    // Some feeds do not have a feed-looking URL.
    if (
      contentType.includes('application/rss+xml') ||
      contentType.includes('application/atom+xml') ||
      contentType.includes('text/xml') ||
      contentType.includes('application/xml')
    ) {
      const direct = await tryParseFeed(inputUrl)
      if (direct) return direct
    }

    if (contentType.includes('html') || contentType === '') {
      const html = await response.text()
      const declaredFeeds = extractFeedLinksFromHtml(html, response.url || inputUrl)

      if (declaredFeeds.length > 0) {
        const declared = await firstWorkingFeed(declaredFeeds.slice(0, 6))
        if (declared) return declared
      }
    }
  }

  // Last resort: try common paths concurrently rather than serially.
  const candidates = COMMON_FEED_PATHS.map((path) => `${parsedInput.origin}${path}`)
  return firstWorkingFeed(candidates)
}