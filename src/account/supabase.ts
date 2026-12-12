/**
 * Everything that talks to Supabase. Loaded only when needed (someone is
 * signed in, or opens the account screen), so signed-out use stays small and
 * fully offline.
 */
import type { AuthError, PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { authStorage } from '../core/storage';
import { AUTH_KEY, SUPABASE_KEY, SUPABASE_URL } from './config';
import type { SignRow } from './merge';
import type { Remote } from './sync';

let clientP: Promise<SupabaseClient> | null = null;

export function client(): Promise<SupabaseClient> {
  return (clientP ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        storage: authStorage,
        storageKey: AUTH_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    }),
  ));
}

/** Words a fan can act on, instead of server error text. */
export function friendly(e: AuthError | PostgrestError | Error | null | undefined): Error {
  const msg = e?.message ?? '';
  const status = (e as { status?: number } | undefined)?.status;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return new Error('No connection. Try again when you have signal.');
  if (/fetch|network|load failed/i.test(msg)) return new Error('Couldn’t reach the server. Check your connection and try again.');
  if (status === 429 || /rate limit|too many/i.test(msg)) return new Error('Too many tries. Wait a minute, then try again.');
  if (/expired|invalid.*(token|otp)|otp.*invalid/i.test(msg)) return new Error('That code didn’t work. Check it, or send a new one.');
  if (/email.*invalid|invalid.*email|validate email/i.test(msg)) return new Error('That email address doesn’t look right.');
  if (/signups not allowed/i.test(msg)) return new Error('New accounts are paused right now. Please try again later.');
  return new Error(msg || 'Something went wrong. Please try again.');
}

type Res = { error: AuthError | PostgrestError | null };

/** Await a Supabase call; throw a friendly error if it failed, else return its data. */
async function must<T = void>(p: PromiseLike<Res>): Promise<T> {
  let res: Res;
  try {
    res = await p;
  } catch (e) {
    throw friendly(e as Error);
  }
  if (res.error) throw friendly(res.error);
  return (res as Res & { data?: unknown }).data as T;
}

type ProfileRow = { sign_order: unknown; order_updated_at: number | string; display_name: string | null };

/** The account's signs and order, as sync.ts needs them. */
export function supabaseRemote(c: SupabaseClient, userId: string): Remote {
  return {
    userId,
    async pull() {
      const [rows, profile] = await Promise.all([
        must<SignRow[] | null>(c.from('signs').select('id,text,style,updated_at,deleted_at')),
        must<ProfileRow | null>(c.from('profiles').select('sign_order,order_updated_at').eq('id', userId).maybeSingle()),
      ]);
      const raw = profile?.sign_order;
      const order = Array.isArray(raw) ? raw.filter((x: unknown): x is string => typeof x === 'string') : [];
      return { rows: rows ?? [], order, orderAt: Number(profile?.order_updated_at) || 0 };
    },
    async push(rows, order) {
      if (rows.length) await must(c.from('signs').upsert(rows.map((r) => ({ ...r, user_id: userId })), { onConflict: 'user_id,id' }));
      if (order) await must(c.from('profiles').upsert({ id: userId, sign_order: order.ids, order_updated_at: order.at }));
    },
  };
}

export const auth = {
  /** Which sign-in buttons to show: Apple and Google appear once they're switched on in Supabase. */
  async providers(): Promise<{ apple: boolean; google: boolean }> {
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
      const s = (await res.json()) as { external?: Record<string, boolean> };
      return { apple: !!s.external?.apple, google: !!s.external?.google };
    } catch {
      return { apple: false, google: false };
    }
  },
  async sendCode(email: string) {
    const c = await client();
    await must(c.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }));
  },
  async verifyCode(email: string, token: string) {
    const c = await client();
    await must(c.auth.verifyOtp({ email, token, type: 'email' }));
  },
  async withProvider(provider: 'apple' | 'google') {
    const c = await client();
    // Comes back to this page; the client finishes signing in from the URL.
    await must(c.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname } }));
  },
  async signOut() {
    const c = await client();
    // This phone only; other devices stay signed in.
    await must(c.auth.signOut({ scope: 'local' }));
  },
  async deleteAccount() {
    const c = await client();
    await must(c.rpc('delete_my_account'));
    await c.auth.signOut({ scope: 'local' });
  },
  async displayName(userId: string): Promise<string> {
    const c = await client();
    const p = await must<ProfileRow | null>(c.from('profiles').select('display_name').eq('id', userId).maybeSingle());
    return p?.display_name ?? '';
  },
  async setDisplayName(userId: string, name: string) {
    const c = await client();
    await must(c.from('profiles').upsert({ id: userId, display_name: name.trim().slice(0, 40) || null }));
  },
};
