import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({ auth: {} })),
}));

const VALID_URL = 'https://abcdefgh.supabase.co';
const VALID_KEY = 'a'.repeat(40);

/** Imports a fresh copy of the module so it re-reads the environment. */
async function loadWith(url: string | undefined, key: string | undefined) {
  vi.stubEnv('VITE_SUPABASE_URL', url as string);
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', key as string);
  vi.resetModules();
  return import('./supabase');
}

describe('supabase client setup (coverage)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.mocked(createClient).mockClear();
  });

  it('is configured with a real project URL and key, and persists the session in auth storage', async () => {
    const mod = await loadWith(VALID_URL, VALID_KEY);
    // The same module instance the fresh client module imported.
    const { AUTH_STORAGE_KEY, authStorage } = await import('./authStorage');
    expect(mod.isSupabaseConfigured).toBe(true);
    expect(createClient).toHaveBeenCalledWith(VALID_URL, VALID_KEY, {
      auth: {
        storage: authStorage,
        storageKey: AUTH_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  });

  it.each([
    ['a missing URL and key', undefined, undefined],
    ['a URL that is not a Supabase project', 'https://example.com', VALID_KEY],
    ['a key that is too short', VALID_URL, 'short-key'],
    ['a dummy URL', 'https://dummy.supabase.co', VALID_KEY],
    ['a dummy key', VALID_URL, `dummy-${VALID_KEY}`],
  ])('is not configured with %s', async (_case, url, key) => {
    const mod = await loadWith(url, key);
    expect(mod.isSupabaseConfigured).toBe(false);
    expect(createClient).toHaveBeenCalledWith(url ?? '', key ?? '', expect.any(Object));
  });
});
