import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

/** False without .env.local (copy .env.example); the app then runs on the mock store. */
export const supabaseConfigured = Boolean(url && key)

// Placeholder values keep imports safe when unconfigured; any request then fails loudly.
export const supabase = createClient<Database>(url || 'http://supabase-not-configured.invalid', key || 'missing')
