/**
 * Where the app keeps things on the device.
 *
 * The web build uses localStorage. The iOS app will swap in Capacitor
 * Preferences (see useStorage), because iOS can clear a web view's
 * localStorage when the phone runs low on space.
 *
 * Every method is async so native storage can drop in without changing callers.
 * Errors never reach the caller: if storage fails, the app still works for this
 * visit and just won't remember.
 */
export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const webKV: KV = {
  async get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode or full */
    }
  },
  async remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

/** In-memory storage, for tests. */
export function memoryKV(seed: Record<string, string> = {}): KV & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return {
    data,
    async get(key) {
      return data.get(key) ?? null;
    },
    async set(key, value) {
      data.set(key, value);
    },
    async remove(key) {
      data.delete(key);
    },
  };
}

let current: KV = webKV;
/** Writes run one after another, so a slow write can never land after a newer one. */
let queue: Promise<unknown> = Promise.resolve();

export function useStorage(kv: KV) {
  current = kv;
  queue = Promise.resolve();
}

export async function readJSON(key: string): Promise<unknown> {
  await queue; // see our own pending writes
  try {
    const raw = await current.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeJSON(key: string, value: unknown): Promise<void> {
  return writeRaw(key, JSON.stringify(value));
}

function writeRaw(key: string, value: string): Promise<void> {
  const kv = current;
  const p = queue.then(() => kv.set(key, value)).catch(() => {});
  queue = p;
  return p;
}

export function removeKey(key: string): Promise<void> {
  const kv = current;
  const p = queue.then(() => kv.remove(key)).catch(() => {});
  queue = p;
  return p;
}

/** The same storage in the shape the Supabase client wants, for keeping the sign-in session. */
export const authStorage = {
  async getItem(key: string) {
    await queue;
    return current.get(key).catch(() => null);
  },
  setItem: (key: string, value: string) => writeRaw(key, value),
  removeItem: (key: string) => removeKey(key),
};
