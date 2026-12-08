import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

/** False without .env.local (copy .env.example); the app then runs on the mock store. */
export const supabaseConfigured = Boolean(url && key)

// Placeholder values keep imports safe when unconfigured; any request then fails loudly.
// On venue wifi a request can hang for minutes, so give up after 10s and let the caller retry.
export const supabase = createClient<Database>(url || 'http://supabase-not-configured.invalid', key || 'missing', {
  global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout?.(10_000) }) },
})
