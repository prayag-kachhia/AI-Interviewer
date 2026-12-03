import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { getMe } from '../lib/api';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: unknown) => mockOnAuthStateChange(cb),
      getUserIdentities: vi.fn().mockResolvedValue({ data: { identities: [] } }),
    },
  },
}));

vi.mock('../lib/api', () => ({
  getMe: vi.fn(),
  deleteUserAccount: vi.fn(),
}));

type AuthChange = (event: string, session: unknown) => void;

const sessionUser = { id: 'u1', email: 'ada@example.com', user_metadata: { full_name: 'Ada' }, identities: [] };
const wrapper = ({ children }: { children: React.ReactNode }) => <AuthProvider>{children}</AuthProvider>;

describe('AuthProvider profile sync (coverage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockOnAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  });

  it('loads the app profile once when sign-in and session restore race each other', async () => {
    let finishProfile: (value: unknown) => void = () => {};
    vi.mocked(getMe).mockReturnValue(new Promise((resolve) => (finishProfile = resolve)) as never);
    mockGetSession.mockResolvedValue({ data: { session: { user: sessionUser } } });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(getMe).toHaveBeenCalledTimes(1));

    // A SIGNED_IN event for the same user arrives while the first profile load is still running.
    const onChange = mockOnAuthStateChange.mock.calls[0][0] as AuthChange;
    act(() => onChange('SIGNED_IN', { user: sessionUser }));
    expect(getMe).toHaveBeenCalledTimes(1);

    await act(async () => finishProfile({ success: true, data: { email: 'ada@example.com', name: 'Ada Lovelace' } }));
    await waitFor(() => expect(result.current.user?.name).toBe('Ada Lovelace'));
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it('does not reload the app profile for a user that is already synced', async () => {
    vi.mocked(getMe).mockResolvedValue({ success: true, data: { email: 'ada@example.com', name: 'Ada Lovelace' } } as never);
    mockGetSession.mockResolvedValue({ data: { session: { user: sessionUser } } });

    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.user?.name).toBe('Ada Lovelace'));

    const onChange = mockOnAuthStateChange.mock.calls[0][0] as AuthChange;
    await act(async () => onChange('USER_UPDATED', { user: sessionUser }));
    expect(getMe).toHaveBeenCalledTimes(1);
  });
});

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
