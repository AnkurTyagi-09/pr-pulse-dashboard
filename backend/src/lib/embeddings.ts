import 'server-only'

const EMBEDDING_DIMENSIONS = 384

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let extractorPromise: Promise<any> | null = null

/**
 * Lazily loads the local sentence-embedding model.
 *
 * The dynamic import prevents Transformers.js and ONNX Runtime from being
 * evaluated until the server actually needs to generate an embedding.
 */
async function getExtractor() {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline, env } = await import('@xenova/transformers')

      // Download the model from Hugging Face rather than expecting model
      // files to be committed inside the application repository.
      env.allowLocalModels = false

      return pipeline(
        'feature-extraction',
        'Xenova/all-MiniLM-L6-v2',
      )
    })().catch((error) => {
      // Reset the promise so a later request can retry after a temporary
      // download, filesystem, or model-loading failure.
      extractorPromise = null
      throw error
    })
  }

  return extractorPromise
}

/**
 * Returns a normalized 384-dimensional embedding for the supplied text.
 */
export async function embedText(text: string): Promise<number[]> {
  const trimmed = text.trim()

  if (!trimmed) {
    return new Array(EMBEDDING_DIMENSIONS).fill(0)
  }

  const extractor = await getExtractor()
  const output = await extractor(trimmed, {
    pooling: 'mean',
    normalize: true,
  })

  const embedding = Array.from(output.data as Float32Array)

  if (embedding.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Unexpected embedding size: expected ${EMBEDDING_DIMENSIONS}, received ${embedding.length}.`,
    )
  }

  return embedding
}

/**
 * Calculates cosine similarity.
 *
 * embedText() returns normalized vectors, so their dot product is equivalent
 * to cosine similarity.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error(
      `Embedding dimensions do not match: ${a.length} and ${b.length}.`,
    )
  }

  let dotProduct = 0

  for (let index = 0; index < a.length; index += 1) {
    dotProduct += a[index] * b[index]
  }

  return dotProduct
}

/**
 * Converts an embedding into a pgvector-compatible string.
 */
export function toPgVector(embedding: number[]): string {
  if (embedding.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Cannot create pgvector: expected ${EMBEDDING_DIMENSIONS} values, received ${embedding.length}.`,
    )
  }

  return `[${embedding.join(',')}]`
}

/**
 * Converts a pgvector value returned by Supabase into a number array.
 */
export function parsePgVector(
  value: string | number[] | null | undefined,
): number[] | null {
  if (!value) return null

  const parsed = Array.isArray(value)
    ? value
    : value
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map((item) => Number(item.trim()))

  if (
    parsed.length !== EMBEDDING_DIMENSIONS ||
    parsed.some((item) => !Number.isFinite(item))
  ) {
    return null
  }

  return parsed
}