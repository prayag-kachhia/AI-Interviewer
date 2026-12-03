import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useAuth } from './AuthContext';

// The default context must not touch Supabase; mock it so nothing real is created.
vi.mock('../lib/supabase', () => ({ isSupabaseConfigured: false, supabase: {} }));
vi.mock('../lib/api', () => ({ getMe: vi.fn(), deleteUserAccount: vi.fn() }));

describe('useAuth outside an AuthProvider (coverage)', () => {
  it('reports a signed-out user that is still loading', () => {
    const { result } = renderHook(() => useAuth());
    expect(result.current.user).toBeNull();
    expect(result.current.loading).toBe(true);
    expect(result.current.staySignedIn).toBe(false);
  });

  it('has safe no-op actions that all report failure', async () => {
    const { result } = renderHook(() => useAuth());
    const auth = result.current;
    const failed = { success: false };

    expect(auth.setStaySignedIn(true)).toBeUndefined();
    await expect(auth.signIn('a@example.com', 'pw')).resolves.toEqual(failed);
    await expect(auth.signUp('A', 'a@example.com', 'pw')).resolves.toEqual(failed);
    await expect(auth.signInWithGoogle()).resolves.toEqual(failed);
    await expect(auth.signInWithGitHub()).resolves.toEqual(failed);
    await expect(auth.linkGitHubIdentity()).resolves.toEqual(failed);
    await expect(auth.refreshIdentities()).resolves.toEqual([]);
    await expect(auth.signOut()).resolves.toBeUndefined();
    const onDeleted = vi.fn();
    await expect(auth.deleteAccount(onDeleted)).resolves.toEqual(failed);
    expect(onDeleted).not.toHaveBeenCalled();
    await expect(auth.resetPasswordForEmail('a@example.com')).resolves.toEqual(failed);
    await expect(auth.updatePassword('N3w!Password#1')).resolves.toEqual(failed);
    await expect(auth.verifyOtp('a@example.com', '123456')).resolves.toEqual(failed);
    await expect(auth.resendOtp('a@example.com')).resolves.toEqual(failed);
  });
});
