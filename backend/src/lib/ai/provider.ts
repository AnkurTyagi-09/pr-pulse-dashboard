/**
 * Thin abstraction so Creative Lab does not care which AI provider is used.
 * Switch providers with AI_PROVIDER=openai|google|nvidia.
 */

export type GenerationRequest = {
  systemPrompt: string
  userPrompt: string
}

export type GenerationResult = {
  text: string
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

function requireEnvironmentVariable(name: string): string {
  const value = process.env[name]?.trim()

  if (!value) {
    throw new Error(`${name} is missing from the backend environment file`)
  }

  return value
}

function removeMarkdownCodeFence(value: string): string {
  const trimmed = value.trim()

  if (!trimmed.startsWith('```')) {
    return trimmed
  }

  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
}

async function callOpenAI({
  systemPrompt,
  userPrompt,
}: GenerationRequest): Promise<GenerationResult> {
  const apiKey = requireEnvironmentVariable('OPENAI_API_KEY')

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.4,
    }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`OpenAI request failed (${res.status}): ${body}`)
  }

  const data = await res.json()
  const content = data.choices?.[0]?.message?.content

  if (!content) {
    throw new Error('OpenAI returned an empty response')
  }

  return {
    text: removeMarkdownCodeFence(content),
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
    totalTokens: data.usage?.total_tokens ?? 0,
  }
}

async function callGoogle({
  systemPrompt,
  userPrompt,
}: GenerationRequest): Promise<GenerationResult> {
  const apiKey = requireEnvironmentVariable('GOOGLE_API_KEY')
  const model =
  process.env.GOOGLE_MODEL || 'gemini-3.1-flash-lite'

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.2,
          maxOutputTokens: 1000,
          thinkingConfig: {
            thinkingBudget: 0,
          },
        },
      }),
    },
  )

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Google AI request failed (${res.status}): ${body}`)
  }

  const data = await res.json()
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text
  const usage = data.usageMetadata ?? {}

  if (!content) {
    throw new Error('Google AI returned an empty response')
  }

  return {
    text: removeMarkdownCodeFence(content),
    promptTokens: usage.promptTokenCount ?? 0,
    completionTokens: usage.candidatesTokenCount ?? 0,
    totalTokens: usage.totalTokenCount ?? 0,
  }
}

async function callNvidia({
  systemPrompt,
  userPrompt,
}: GenerationRequest): Promise<GenerationResult> {
  const apiKey = requireEnvironmentVariable('NVIDIA_API_KEY')
  const baseUrl = (
    process.env.NVIDIA_BASE_URL ||
    'https://integrate.api.nvidia.com/v1'
  ).replace(/\/+$/, '')

  const model =
    process.env.NVIDIA_MODEL || 'meta/llama-3.3-70b-instruct'

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content: `${systemPrompt}\n\nReturn only one valid JSON object. Do not wrap it in Markdown code fences and do not add explanatory text.`,
        },
        {
          role: 'user',
          content: userPrompt,
        },
      ],
      temperature: 0.3,
      max_tokens: 2500,
      stream: false,
    }),
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`NVIDIA AI request failed (${res.status}): ${body}`)
  }

  const data = await res.json()
  const content = data.choices?.[0]?.message?.content

  if (!content) {
    throw new Error('NVIDIA AI returned an empty response')
  }

  return {
    text: removeMarkdownCodeFence(content),
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
    totalTokens: data.usage?.total_tokens ?? 0,
  }
}

export async function generate(
  request: GenerationRequest,
): Promise<GenerationResult> {
  const provider = (process.env.AI_PROVIDER || 'openai').toLowerCase()

  if (provider === 'google') {
    return callGoogle(request)
  }

  if (provider === 'nvidia') {
    return callNvidia(request)
  }

  if (provider === 'openai') {
    return callOpenAI(request)
  }

  throw new Error(
    `Unsupported AI_PROVIDER "${provider}". Use openai, google, or nvidia.`,
  )
}

/**
 * Rough USD estimate. NVIDIA defaults to zero for hosted prototype testing.
 * Set NVIDIA_RATE_PER_MILLION_TOKENS if you later use a paid NVIDIA endpoint.
 */
export function estimateCostUsd(totalTokens: number): number {
  const provider = (process.env.AI_PROVIDER || 'openai').toLowerCase()

  const ratePerMillionTokens =
    provider === 'google'
      ? 0.35
      : provider === 'nvidia'
        ? Number(process.env.NVIDIA_RATE_PER_MILLION_TOKENS || '0')
        : 0.6

  return (totalTokens / 1_000_000) * ratePerMillionTokens
}