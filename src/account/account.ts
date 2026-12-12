/**
 * The account as the screens see it: who's signed in, how syncing is going,
 * and the actions. Supabase code loads only when it's needed.
 */
import type { SupabaseClient, Session } from '@supabase/supabase-js';
import { authStorage } from '../core/storage';
import type { Banner } from '../core/types';
import { AUTH_KEY, accountsEnabled } from './config';
import { Sync, type SyncStatus } from './sync';

type Mod = typeof import('./supabase');

export interface AccountUser {
  id: string;
  email: string | null;
  /** 'email', 'apple' or 'google' */
  provider: string;
}

export interface Account {
  readonly enabled: boolean;
  /** Whether we know yet if someone is signed in. */
  readonly ready: boolean;
  readonly user: AccountUser | null;
  readonly status: SyncStatus;
  /** An error that came back from Apple or Google sign-in, shown once. */
  takeRedirectError(): string | null;
  on(fn: () => void): () => void;
  /** Load the sign-in code (the account screen calls this). */
  open(): Promise<void>;
  providers(): Promise<{ apple: boolean; google: boolean }>;
  sendCode(email: string): Promise<void>;
  verifyCode(email: string, code: string): Promise<void>;
  signInWith(provider: 'apple' | 'google'): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
  displayName(): Promise<string>;
  setDisplayName(name: string): Promise<void>;
  syncNow(): Promise<void>;
  noteChange(prev: readonly Banner[], next: readonly Banner[]): void;
}

export function createAccount(o: { getSigns(): Banner[]; setSigns(list: Banner[]): void }): Account {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((f) => f());
  const sync = new Sync({ ...o, onStatus: emit });
  let user: AccountUser | null = null;
  let ready = !accountsEnabled;
  let mod: Promise<Mod> | null = null;

  const params = new URLSearchParams(location.search);
  const returning = params.has('code') || params.has('error');
  let redirectError = params.get('error_description');

  function cleanUrl() {
    if (returning) history.replaceState(null, '', location.pathname + location.hash);
  }

  function onSession(m: Mod, c: SupabaseClient, session: Session | null) {
    const u = session?.user;
    const next: AccountUser | null = u
      ? { id: u.id, email: u.email ?? null, provider: String(u.app_metadata?.provider ?? 'email') }
      : null;
    const changed = next?.id !== user?.id;
    user = next;
    ready = true;
    if (changed) {
      sync.connect(next ? m.supabaseRemote(c, next.id) : null);
      if (next) void sync.run();
    }
    cleanUrl();
    emit();
  }

  const load = () =>
    (mod ??= import('./supabase').then(async (m) => {
      const c = await m.client();
      // Supabase advises not calling it from inside this callback, hence the timeout.
      c.auth.onAuthStateChange((_event, session) => setTimeout(() => onSession(m, c, session), 0));
      return m;
    }));

  const withMod = async () => (await load()).auth;

  if (accountsEnabled) {
    authStorage.getItem(AUTH_KEY).then((stored) => {
      if (stored || returning) void load();
      else {
        ready = true;
        emit();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void sync.run();
    });
    window.addEventListener('online', () => void sync.run());
  }

  return {
    enabled: accountsEnabled,
    get ready() {
      return ready;
    },
    get user() {
      return user;
    },
    get status() {
      return sync.status;
    },
    takeRedirectError() {
      const e = redirectError;
      redirectError = null;
      return e;
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    open: async () => {
      await load();
    },
    providers: async () => (await withMod()).providers(),
    sendCode: async (email) => (await withMod()).sendCode(email),
    verifyCode: async (email, code) => (await withMod()).verifyCode(email, code),
    signInWith: async (p) => (await withMod()).withProvider(p),
    signOut: async () => (await withMod()).signOut(),
    deleteAccount: async () => (await withMod()).deleteAccount(),
    displayName: async () => (user ? (await withMod()).displayName(user.id) : ''),
    setDisplayName: async (name) => {
      if (user) await (await withMod()).setDisplayName(user.id, name);
    },
    syncNow: () => sync.run(),
    noteChange: (prev, next) => void sync.noteChange(prev, next),
  };
}
