import { pipeline } from '@xenova/transformers'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let extractorPromise: Promise<any> | null = null

/**
 * Lazily loads a small local sentence-embedding model (all-MiniLM-L6-v2,
 * 384 dimensions) via transformers.js. Runs entirely on this server —
 * no external API call, no per-request cost. The first call after a cold
 * start is slow (downloads + loads the ~90MB model once); every call
 * after that reuses the cached pipeline in memory.
 *
 * Requires a persistent Node.js process (not an edge/serverless runtime
 * with a tight cold-start budget) — verify this is fine for wherever
 * feedSync/matchArticles actually run before relying on it in production.
 */
function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2')
  }
  return extractorPromise
}

/** Returns a normalized 384-dim embedding for the given text. */
export async function embedText(text: string): Promise<number[]> {
  const trimmed = text.trim()
  if (!trimmed) return new Array(384).fill(0)

  const extractor = await getExtractor()
  const output = await extractor(trimmed, { pooling: 'mean', normalize: true })
  return Array.from(output.data as Float32Array)
}

/**
 * Cosine similarity between two embeddings. Since embedText() already
 * normalizes its output, a plain dot product IS the cosine similarity —
 * no need to divide by magnitudes.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0
  for (let i = 0; i < a.length && i < b.length; i++) dot += a[i] * b[i]
  return dot
}

/** Formats a JS number array for insertion into a pgvector column via supabase-js. */
export function toPgVector(embedding: number[]): string {
  return `[${embedding.join(',')}]`
}

/**
 * Parses a pgvector value read back from Supabase. supabase-js doesn't
 * know about the `vector` type, so it comes back as a raw string like
 * "[0.01,-0.02,...]" — this turns it back into a number[].
 */
export function parsePgVector(value: string | number[] | null | undefined): number[] | null {
  if (!value) return null
  if (Array.isArray(value)) return value
  return value
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map(Number)
}