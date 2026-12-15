import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** False until a Supabase project is configured. The public pages read FastAPI
 * and work without it; sign-in and administration stay closed. */
export const supabaseConfigured = Boolean(url && anonKey);

// Only reached through the legacy data layer (src/lib/api.ts) and code guarded
// by supabaseConfigured, so the cast never hands anyone a null client in use.
export const supabase = (supabaseConfigured ? createClient(url!, anonKey!) : null) as SupabaseClient;
