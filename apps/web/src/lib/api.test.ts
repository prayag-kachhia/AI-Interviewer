import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import api, { getMe } from './api';
import type { MeResponse } from '../types';

vi.mock('./supabase', () => ({
  isSupabaseConfigured: false,
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
  },
}));

describe('getMe', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requests /auth/me and returns a typed MeResponse', async () => {
    const payload: MeResponse = {
      success: true,
      data: {
        id: 'user-1',
        supabaseUserId: 'sb-1',
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        isAdmin: false,
        githubUsername: 'adalovelace',
      },
    };

    const getSpy = vi.spyOn(api, 'get').mockResolvedValueOnce({ data: payload });

    const result = await getMe();

    expect(getSpy).toHaveBeenCalledWith('/auth/me');
    expect(result).toEqual(payload);
    expectTypeOf(result).toEqualTypeOf<MeResponse>();
    if (result.success) {
      expect(result.data.email).toBe('ada@example.com');
    }
  });

  it('narrows error responses when success is false', async () => {
    const errorPayload: MeResponse = {
      success: false,
      message: 'User not found',
    };

    vi.spyOn(api, 'get').mockResolvedValueOnce({ data: errorPayload });

    const result = await getMe();

    expect(result).toEqual(errorPayload);
    if (!result.success) {
      expectTypeOf(result.message).toEqualTypeOf<string>();
      expect(result.message).toBe('User not found');
    }
  });
});
