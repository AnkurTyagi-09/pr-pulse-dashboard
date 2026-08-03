import { createClient } from '@supabase/supabase-js'

/**
 * Service-role Supabase client — bypasses Row Level Security entirely.
 * Only use this inside routes that genuinely need admin-level privileges
 * (e.g. deleting an auth.users row, which the anon/RLS-scoped client
 * can never do).
 *
 * SUPABASE_SERVICE_ROLE_KEY must be set as a server-only env var.
 * Never prefix it with NEXT_PUBLIC_ — that would ship it to the browser.
 */
export function createSupabaseAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}