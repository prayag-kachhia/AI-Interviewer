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
