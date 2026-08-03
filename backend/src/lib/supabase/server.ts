import { createClient } from '@supabase/supabase-js'

/**
 * Creates a Supabase client scoped to whatever user's access token is on
 * this request's Authorization header.
 *
 * Why not cookies? The frontend (Vite, e.g. localhost:5173) and this API
 * (Next.js, e.g. localhost:3000) are different origins/projects, so a
 * cookie set by one is never sent to the other. Instead, the frontend's
 * API client (src/lib/api.ts) attaches the Supabase session's access token
 * as `Authorization: Bearer <token>` on every request, and this client
 * uses that token for every query — so Row Level Security policies still
 * see the correct auth.uid().
 */
export function createSupabaseServerClient(request: Request) {
  const authHeader = request.headers.get('authorization') ?? ''

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}
