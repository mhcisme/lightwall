/**
 * The Supabase project behind accounts. Both values are public by design:
 * they ship inside the app, and the database's row-level security (see
 * supabase/migrations) is what keeps each person's data private.
 * Override with VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY, or set
 * either to an empty string to build without accounts.
 */
const env = import.meta.env;
export const SUPABASE_URL: string = env.VITE_SUPABASE_URL ?? 'https://fayextlaaxuquhibqvut.supabase.co';
export const SUPABASE_KEY: string = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_odXpgKnEEldJx8ac8L533w_GZlakSt8';
export const accountsEnabled = !!(SUPABASE_URL && SUPABASE_KEY);

/** Where the sign-in session is kept on the device. */
export const AUTH_KEY = 'idoled.auth.v1';
