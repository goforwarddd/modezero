import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getEnv } from './env';
import { fetchAs } from './timing';

// Optional database: a Supabase project for Mode Zero. It keeps booking requests for Avi and the
// course waiting list (tables in supabase/migrations/). Without it the site still works: requests
// are only emailed.
//
// Only this Worker talks to it, with the project's secret key (Cloudflare secret SUPABASE_SECRET_KEY).
// Row level security is on with no policies, so the public key can't read or write anything.

let client: SupabaseClient | undefined;
let clientFor = '';

/** The Supabase client, or undefined while SUPABASE_URL / SUPABASE_SECRET_KEY are not set. */
export function getDB(): SupabaseClient | undefined {
  const url = getEnv('SUPABASE_URL');
  const key = getEnv('SUPABASE_SECRET_KEY') ?? getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return undefined;
  if (!client || clientFor !== url + key) {
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      // every question to the database is timed (src/lib/timing.ts)
      global: { fetch: fetchAs('db') },
    });
    clientFor = url + key;
  }
  return client;
}

/** Unwraps a Supabase answer, throwing its error so callers handle one kind of failure. */
export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
