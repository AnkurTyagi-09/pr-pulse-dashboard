/**
 * Builds the prompt for turning a verified opportunity into a PR direction.
 * Facts, project context, and hard constraints are kept in clearly labeled
 * sections so the model can't blend "what the article says" with
 * "what the project claims" — the boundary the spec calls out explicitly.
 */

export type CreativeLabContext = {
  article: {
    headline: string
    excerpt: string
    publication: string | null
    originalUrl: string
    publishedAt: string | null
  }
  project: {
    name: string
    clientDescription: string | null
    sector: string | null
  }
  spokesperson: { name: string; title: string | null } | null
  proofPoints: string[]
  claimsToAvoid: string[]
  targetMedia: string[]
  userInstructions?: string
}

export const CREATIVE_LAB_SYSTEM_PROMPT = `You are a PR strategist assisting a communications professional.
You will be given: a news article, a client project profile, approved proof
points, an approved spokesperson, and a list of claims that must NOT be made.

Rules:
- Never invent facts, statistics, or quotes not present in the supplied
  material.
- Never make any claim listed under "Claims to avoid".
- Clearly distinguish, in your own structure, between facts from the
  article and recommendations you are adding.
- If a proof point does not genuinely support the angle, do not force it in.
- Output strict JSON matching the schema described in the user message.
No prose outside the JSON.`

export function buildCreativeLabPrompt(ctx: CreativeLabContext): string {
  return `
## Source article (facts — do not alter or extend)
Headline: ${ctx.article.headline}
Publication: ${ctx.article.publication ?? 'Unknown'}
Published: ${ctx.article.publishedAt ?? 'Unknown'}
URL: ${ctx.article.originalUrl}
Excerpt: ${ctx.article.excerpt}

## Project context
Name: ${ctx.project.name}
Description: ${ctx.project.clientDescription ?? 'N/A'}
Sector: ${ctx.project.sector ?? 'N/A'}

## Approved spokesperson
${ctx.spokesperson ? `${ctx.spokesperson.name}${ctx.spokesperson.title ? `, ${ctx.spokesperson.title}` : ''}` : 'None approved yet — recommend the story proceed without a named spokesperson.'}

## Approved proof points (only use these — do not fabricate others)
${ctx.proofPoints.length ? ctx.proofPoints.map((p) => `- ${p}`).join('\n') : '(none provided)'}

## Claims to avoid (never state or imply these)
${ctx.claimsToAvoid.length ? ctx.claimsToAvoid.map((c) => `- ${c}`).join('\n') : '(none specified)'}

## Target media
${ctx.targetMedia.length ? ctx.targetMedia.join(', ') : 'Not specified — recommend suitable outlets.'}

${ctx.userInstructions ? `## Additional instructions from the user\n${ctx.userInstructions}` : ''}

## Required JSON output shape
{
  "angle": string,
  "whyRelevantNow": string,
  "reactiveCommentary": string,
  "proactivePitch": string,
  "suggestedSpokesperson": string,
  "targetMedia": string[],
  "talkingPoints": string[],
  "supportingProofPoints": string[],
  "sourceReferences": string[],
  "claimsNeedingVerification": string[]
}
`.trim()
}
