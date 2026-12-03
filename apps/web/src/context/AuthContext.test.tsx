import '@testing-library/jest-dom/vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { AuthProvider, useAuth } from './AuthContext';
import { getStaySignedIn, clearAuthStorage, STAY_SIGNED_IN_KEY } from '../lib/authStorage';
import * as api from '../lib/api';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithOAuth = vi.fn();
const mockLinkIdentity = vi.fn();
const mockGetUserIdentities = vi.fn();
const mockGetUser = vi.fn();
const mockSignOut = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSignUp = vi.fn();
const mockResetPasswordForEmail = vi.fn();
const mockUpdateUser = vi.fn();
const mockVerifyOtp = vi.fn();
const mockResend = vi.fn();

let mockIsSupabaseConfigured = true;

vi.mock('../lib/supabase', () => ({
  get isSupabaseConfigured() {
    return mockIsSupabaseConfigured;
  },
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: any) => mockOnAuthStateChange(cb),
      signInWithOAuth: (params: any) => mockSignInWithOAuth(params),
      linkIdentity: (params: any) => mockLinkIdentity(params),
      getUserIdentities: () => mockGetUserIdentities(),
      getUser: () => mockGetUser(),
      signOut: () => mockSignOut(),
      signInWithPassword: (params: any) => mockSignInWithPassword(params),
      signUp: (params: any) => mockSignUp(params),
      resetPasswordForEmail: (email: string, opts: any) => mockResetPasswordForEmail(email, opts),
      updateUser: (params: any) => mockUpdateUser(params),
      verifyOtp: (params: any) => mockVerifyOtp(params),
      resend: (params: any) => mockResend(params),
    },
  },
}));

vi.mock('../lib/api', () => ({
  getMe: vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'u1', email: 'test@example.com', name: 'Test User' },
  }),
  deleteUserAccount: vi.fn().mockResolvedValue({ success: true }),
}));

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <AuthProvider>{children}</AuthProvider>
);

describe('AuthContext - GitHub OAuth and Identity Linking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsSupabaseConfigured = true;
    localStorage.clear();
    sessionStorage.clear();
    clearAuthStorage();

    mockGetSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
    mockSignInWithOAuth.mockResolvedValue({ error: null });
    mockSignOut.mockResolvedValue({ error: null });
    mockLinkIdentity.mockResolvedValue({ data: { url: 'https://github.com/login/oauth/authorize' }, error: null });
    mockGetUserIdentities.mockResolvedValue({
      data: { identities: [] },
      error: null,
    });
  });

  describe('signInWithGitHub', () => {
    it('initiates OAuth flow with provider "github" and dashboard redirect', async () => {
      const { result } = renderHook(() => useAuth(), { wrapper });

      let response: any;
      await act(async () => {
        response = await result.current.signInWithGitHub(false);
      });

      expect(response).toEqual({ success: true });
      expect(mockSignInWithOAuth).toHaveBeenCalledWith({
        provider: 'github',
        options: {
          redirectTo: expect.stringContaining('/dashboard'),
        },
      });
      expect(getStaySignedIn()).toBe(false);
    });

    it('preserves staySignedIn: true when requested', async () => {
      const { result } = renderHook(() => useAuth(), { wrapper });

      let response: any;
      await act(async () => {
        response = await result.current.signInWithGitHub(true);
      });

      expect(response).toEqual({ success: true });
      expect(getStaySignedIn()).toBe(true);
      expect(localStorage.getItem(STAY_SIGNED_IN_KEY)).toBe('true');
    });

    it('returns error when Supabase is not configured', async () => {
      mockIsSupabaseConfigured = false;
      const { result } = renderHook(() => useAuth(), { wrapper });

      let response: any;
      await act(async () => {
        response = await result.current.signInWithGitHub();
      });

      expect(response.success).toBe(false);
      expect(response.message).toContain('Supabase is not configured');
      expect(mockSignInWithOAuth).not.toHaveBeenCalled();
    });

    it('returns error when signInWithOAuth fails', async () => {
      mockSignInWithOAuth.mockResolvedValueOnce({
        error: { message: 'Provider disabled in dashboard' },
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      let response: any;
      await act(async () => {
        response = await result.current.signInWithGitHub();
      });

      expect(response).toEqual({
        success: false,
        message: 'Provider disabled in dashboard',
      });
    });
  });

  describe('linkGitHubIdentity', () => {
    it('calls linkIdentity with provider "github" and profile redirect when user is authenticated', async () => {
      mockGetSession.mockResolvedValue({
        data: {
          session: {
            user: { id: 'u1', email: 'user@example.com' },
          },
        },
        error: null,
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      let response: any;
      await act(async () => {
        response = await result.current.linkGitHubIdentity();
      });

      expect(response.success).toBe(true);
      expect(mockLinkIdentity).toHaveBeenCalledWith({
        provider: 'github',
        options: {
          redirectTo: expect.stringContaining('/profile'),
        },
      });
    });

    it('fails when user is not authenticated', async () => {
      mockGetSession.mockResolvedValue({
        data: { session: null },
        error: null,
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      let response: any;
      await act(async () => {
        response = await result.current.linkGitHubIdentity();
      });

      expect(response.success).toBe(false);
      expect(response.message).toContain('must be signed in');
      expect(mockLinkIdentity).not.toHaveBeenCalled();
    });

    it('handles linkIdentity errors, including identity already linked', async () => {
      mockGetSession.mockResolvedValue({
        data: {
          session: {
            user: { id: 'u1', email: 'user@example.com' },
          },
        },
        error: null,
      });
      mockLinkIdentity.mockResolvedValueOnce({
        error: { message: 'Identity is already linked to another user' },
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      let response: any;
      await act(async () => {
        response = await result.current.linkGitHubIdentity();
      });

      expect(response).toEqual({
        success: false,
        message: 'Identity is already linked to another user',
      });
    });
  });

  describe('refreshIdentities', () => {
    it('fetches fresh identities and populates user.githubUsername from verified identity', async () => {
      const mockSessionUser = {
        id: 'u1',
        email: 'user@example.com',
        user_metadata: { full_name: 'Test Candidate' },
      };

      mockGetSession.mockResolvedValue({
        data: {
          session: { user: mockSessionUser },
        },
        error: null,
      });

      mockGetUserIdentities.mockResolvedValue({
        data: {
          identities: [
            {
              id: 'id-gh',
              identity_id: 'gh-123',
              provider: 'github',
              identity_data: { user_name: 'octocat-verified' },
            },
          ],
        },
        error: null,
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await result.current.refreshIdentities();
      });

      expect(result.current.user?.githubUsername).toBe('octocat-verified');
      expect(result.current.user?.identities?.length).toBe(1);
      expect(result.current.user?.identities?.[0].provider).toBe('github');
    });

    it('maintains a stable function reference across re-renders', async () => {
      const { result, rerender } = renderHook(() => useAuth(), { wrapper });

      const firstRef = result.current.refreshIdentities;
      rerender();
      const secondRef = result.current.refreshIdentities;

      expect(firstRef).toBe(secondRef);
    });

    it('falls back to supabase.auth.getUser when getUserIdentities fails and handles unconfigured/error cases', async () => {
      mockIsSupabaseConfigured = false;
      const unconf = renderHook(() => useAuth(), { wrapper });
      expect(await unconf.result.current.refreshIdentities()).toEqual([]);

      mockIsSupabaseConfigured = true;
      mockGetSession.mockResolvedValue({
        data: { session: { user: { id: 'u1', email: 'u@example.com' } } },
        error: null,
      });
      mockGetUserIdentities.mockResolvedValue({ data: null, error: { message: 'not supported' } });
      mockGetUser.mockResolvedValue({
        data: {
          user: {
            identities: [{ id: 'gh1', provider: 'github', identity_data: { user_name: 'ghuser' } }],
          },
        },
        error: null,
      });

      const { result } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      let ids: any[] = [];
      await act(async () => {
        ids = await result.current.refreshIdentities();
      });
      expect(ids).toHaveLength(1);
      expect(result.current.user?.githubUsername).toBe('ghuser');

      // Swallows thrown error and returns []
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
      mockGetUserIdentities.mockRejectedValueOnce(new Error('network'));
      await act(async () => {
        ids = await result.current.refreshIdentities();
      });
      expect(ids).toEqual([]);
      expect(warnSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
    });
  });

  describe('AuthContext full auth flows and state listener', () => {
    beforeEach(() => {
      vi.mocked(api.getMe).mockResolvedValue({
        success: true,
        data: {
          id: 'u1',
          supabaseUserId: 'sb-1',
          email: 'test@example.com',
          name: 'Test User',
          isAdmin: true,
          githubUsername: null,
        },
      });
      vi.mocked(api.deleteUserAccount).mockResolvedValue({
        success: true,
        message: 'Account deleted successfully',
      });
      mockSignOut.mockResolvedValue({ error: null });
    });

    it('handles onAuthStateChange SIGNED_IN, user switch, SIGNED_OUT, and unsubscribe on unmount', async () => {
      let authCallback: ((event: string, session: any) => void) | null = null;
      const unsubscribe = vi.fn();
      mockOnAuthStateChange.mockImplementation((cb: any) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe } } };
      });

      const { result, unmount } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => {
        authCallback?.('SIGNED_IN', {
          user: { id: 'u1', email: 'u1@example.com', user_metadata: { name: 'User One' } },
        });
        await Promise.resolve();
      });
      expect(result.current.user?.id).toBe('u1');
      expect(result.current.user?.isAdmin).toBe(true);

      // Switching to another user resets sync cache and re-syncs
      vi.mocked(api.getMe).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'u2',
          supabaseUserId: 'sb-2',
          email: 'u2@example.com',
          name: 'User Two',
          isAdmin: false,
          githubUsername: null,
        },
      });
      await act(async () => {
        authCallback?.('USER_UPDATED', {
          user: { id: 'u2', email: 'u2@example.com', user_metadata: {} },
        });
        await Promise.resolve();
      });
      expect(result.current.user?.id).toBe('u2');

      localStorage.setItem('selectedRole', 'backend');
      sessionStorage.setItem('selectedRole', 'backend');
      await act(async () => {
        authCallback?.('SIGNED_OUT', null);
      });
      expect(result.current.user).toBeNull();
      expect(localStorage.getItem('selectedRole')).toBeNull();
      expect(sessionStorage.getItem('selectedRole')).toBeNull();

      unmount();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it('covers signIn branches: unconfigured, unconfirmed email, missing session, success, and exception', async () => {
      mockIsSupabaseConfigured = false;
      const unconf = renderHook(() => useAuth(), { wrapper });
      expect((await unconf.result.current.signIn('a@b.com', 'pw')).success).toBe(false);

      mockIsSupabaseConfigured = true;
      const { result } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { message: 'Email not confirmed' },
      });
      let res = await result.current.signIn('User@Example.com', 'pw', true);
      expect(res).toMatchObject({ success: false, needsVerification: true, email: 'user@example.com' });

      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials' },
      });
      res = await result.current.signIn('user@example.com', 'wrong');
      expect(res).toMatchObject({ success: false, needsVerification: false, message: 'Invalid login credentials' });

      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      });
      res = await result.current.signIn('user@example.com', 'pw');
      expect(res.message).toContain('no active session');

      mockSignInWithPassword.mockRejectedValueOnce(new Error('Sign-in crashed'));
      res = await result.current.signIn('user@example.com', 'pw');
      expect(res).toEqual({ success: false, message: 'Sign-in crashed' });

      mockSignInWithPassword.mockResolvedValueOnce({
        data: { user: { id: 'u1', email: 'user@example.com' }, session: { access_token: 't' } },
        error: null,
      });
      await act(async () => {
        res = await result.current.signIn('user@example.com', 'pw');
      });
      expect(res).toEqual({ success: true });
      expect(result.current.user?.id).toBe('u1');
    });

    it('covers signUp branches: unconfigured, already registered, anti-enum, no session, profile sync fail, success, and throw', async () => {
      mockIsSupabaseConfigured = false;
      const unconf = renderHook(() => useAuth(), { wrapper });
      expect((await unconf.result.current.signUp('Jane', 'j@b.com', 'pw')).success).toBe(false);

      mockIsSupabaseConfigured = true;
      const { result } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      mockSignUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: 'User already registered' } });
      expect(await result.current.signUp('Jane', 'j@b.com', 'pw')).toMatchObject({ success: true, needsVerification: true });

      mockSignUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: 'Password too short' } });
      expect(await result.current.signUp('Jane', 'j@b.com', 'pw')).toEqual({ success: false, message: 'Password too short' });

      mockSignUp.mockResolvedValueOnce({ data: { user: { id: 'u1', identities: [] }, session: null }, error: null });
      expect(await result.current.signUp('Jane', 'j@b.com', 'pw')).toMatchObject({ success: true, needsVerification: true });

      mockSignUp.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
      expect(await result.current.signUp('Jane', 'j@b.com', 'pw')).toEqual({ success: false, message: 'Registration failed.' });

      mockSignUp.mockResolvedValueOnce({ data: { user: { id: 'u1', identities: [{}] }, session: null }, error: null });
      expect(await result.current.signUp('Jane', 'j@b.com', 'pw')).toMatchObject({ success: true, needsVerification: true });

      // Session exists, but getMe returns success: false -> signs out
      vi.mocked(api.getMe).mockResolvedValueOnce({ success: false, message: 'Profile not found' });
      mockSignUp.mockResolvedValueOnce({ data: { user: { id: 'u1', identities: [{}] }, session: { access_token: 't' } }, error: null });
      const syncFailRes = await result.current.signUp('Jane', 'j@b.com', 'pw');
      expect(syncFailRes.success).toBe(false);
      expect(mockSignOut).toHaveBeenCalled();

      // Session exists & getMe succeeds
      vi.mocked(api.getMe).mockResolvedValueOnce({
        success: true,
        data: {
          id: 'u1',
          supabaseUserId: 'sb-1',
          email: 'j@b.com',
          name: 'Jane',
          isAdmin: false,
          githubUsername: null,
        },
      });
      mockSignUp.mockResolvedValueOnce({ data: { user: { id: 'u1', identities: [{}] }, session: { access_token: 't' } }, error: null });
      let okRes: any;
      await act(async () => {
        okRes = await result.current.signUp('Jane', 'j@b.com', 'pw');
      });
      expect(okRes).toEqual({ success: true });

      mockSignUp.mockRejectedValueOnce(new Error('Network down'));
      expect(await result.current.signUp('Jane', 'j@b.com', 'pw')).toEqual({ success: false, message: 'Network down' });
    });

    it('covers signInWithGoogle, signInWithGitHub throw, linkGitHubIdentity throw, signOut, and deleteAccount', async () => {
      mockIsSupabaseConfigured = false;
      const unconf = renderHook(() => useAuth(), { wrapper });
      expect((await unconf.result.current.signInWithGoogle()).success).toBe(false);
      expect((await unconf.result.current.linkGitHubIdentity()).success).toBe(false);

      mockIsSupabaseConfigured = true;
      const { result } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      expect(await result.current.signInWithGoogle(true)).toEqual({ success: true });
      mockSignInWithOAuth.mockResolvedValueOnce({ error: { message: 'Google disabled' } });
      expect(await result.current.signInWithGoogle()).toEqual({ success: false, message: 'Google disabled' });
      mockSignInWithOAuth.mockRejectedValueOnce(new Error('OAuth crash'));
      expect(await result.current.signInWithGoogle()).toEqual({ success: false, message: 'OAuth crash' });

      mockSignInWithOAuth.mockRejectedValueOnce(new Error('GH crash'));
      expect(await result.current.signInWithGitHub()).toEqual({ success: false, message: 'GH crash' });

      mockGetSession.mockRejectedValueOnce(new Error('Session crash'));
      expect(await result.current.linkGitHubIdentity()).toEqual({ success: false, message: 'Session crash' });

      // signOut catches errors
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      mockSignOut.mockRejectedValueOnce(new Error('SignOut failed'));
      await act(async () => {
        await result.current.signOut();
      });
      expect(result.current.user).toBeNull();

      // deleteAccount catches onDeleted throw and API error
      const onDeleted = vi.fn(() => {
        throw new Error('nav failed');
      });
      let delRes: any;
      await act(async () => {
        delRes = await result.current.deleteAccount(onDeleted);
      });
      expect(delRes.success).toBe(true);

      vi.mocked(api.deleteUserAccount).mockRejectedValueOnce({ response: { data: { message: 'Cannot delete' } } });
      expect(await result.current.deleteAccount()).toEqual({ success: false, message: 'Cannot delete' });
      errSpy.mockRestore();
    });

    it('covers resetPasswordForEmail, updatePassword, verifyOtp, and resendOtp', async () => {
      mockIsSupabaseConfigured = false;
      const unconf = renderHook(() => useAuth(), { wrapper });
      expect((await unconf.result.current.resetPasswordForEmail('a@b.com')).success).toBe(false);
      expect((await unconf.result.current.updatePassword('newpw')).success).toBe(false);
      expect((await unconf.result.current.verifyOtp('a@b.com', '123456')).success).toBe(false);
      expect((await unconf.result.current.resendOtp('a@b.com')).success).toBe(false);

      mockIsSupabaseConfigured = true;
      const { result } = renderHook(() => useAuth(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      // resetPasswordForEmail
      mockResetPasswordForEmail.mockResolvedValueOnce({ error: null });
      expect((await result.current.resetPasswordForEmail('A@B.com')).success).toBe(true);
      mockResetPasswordForEmail.mockResolvedValueOnce({ error: { message: 'Rate limited' } });
      expect(await result.current.resetPasswordForEmail('a@b.com')).toEqual({ success: false, message: 'Rate limited' });
      mockResetPasswordForEmail.mockRejectedValueOnce(new Error('Reset fail'));
      expect(await result.current.resetPasswordForEmail('a@b.com')).toEqual({ success: false, message: 'Reset fail' });

      // updatePassword
      mockUpdateUser.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null });
      expect((await result.current.updatePassword('Strong1!')).success).toBe(true);
      mockUpdateUser.mockResolvedValueOnce({ data: { user: null }, error: null });
      expect(await result.current.updatePassword('Strong1!')).toEqual({ success: false, message: 'Failed to update password.' });
      mockUpdateUser.mockResolvedValueOnce({ data: { user: null }, error: { message: 'Same password' } });
      expect(await result.current.updatePassword('Strong1!')).toEqual({ success: false, message: 'Same password' });
      mockUpdateUser.mockRejectedValueOnce(new Error('Update crash'));
      expect(await result.current.updatePassword('Strong1!')).toEqual({ success: false, message: 'Update crash' });

      // verifyOtp
      mockVerifyOtp.mockResolvedValueOnce({ data: { user: null, session: null }, error: { message: 'Expired' } });
      expect(await result.current.verifyOtp('a@b.com', '123456')).toEqual({ success: false, message: 'Expired' });
      mockVerifyOtp.mockResolvedValueOnce({ data: { user: { id: 'u1' }, session: null }, error: null });
      expect((await result.current.verifyOtp('a@b.com', '123456')).success).toBe(false);
      mockVerifyOtp.mockRejectedValueOnce(new Error('OTP crash'));
      expect(await result.current.verifyOtp('a@b.com', '123456')).toEqual({ success: false, message: 'OTP crash' });
      mockVerifyOtp.mockResolvedValueOnce({
        data: { user: { id: 'u1', email: 'a@b.com' }, session: { access_token: 'tok' } },
        error: null,
      });
      await act(async () => {
        expect(await result.current.verifyOtp('a@b.com', '123456')).toEqual({ success: true });
      });

      // resendOtp
      mockResend.mockResolvedValueOnce({ error: null });
      expect((await result.current.resendOtp('a@b.com')).success).toBe(true);
      mockResend.mockResolvedValueOnce({ error: { message: 'Already confirmed' } });
      expect((await result.current.resendOtp('a@b.com')).success).toBe(true);
      mockResend.mockResolvedValueOnce({ error: { message: 'Too many requests' } });
      expect(await result.current.resendOtp('a@b.com')).toEqual({ success: false, message: 'Too many requests' });
      mockResend.mockRejectedValueOnce(new Error('Resend crash'));
      expect(await result.current.resendOtp('a@b.com')).toEqual({ success: false, message: 'Resend crash' });
    });
  });

  describe('deleteAccount', () => {
    it('completes signOut and clears auth state before invoking onDeleted once', async () => {
      const mockUser = {
        id: 'u-del-1',
        email: 'delete@example.com',
        user_metadata: { full_name: 'Delete User' },
      };

      mockGetSession.mockResolvedValueOnce({
        data: { session: { user: mockUser, access_token: 'token-1' } },
        error: null,
      });

      const api = await import('../lib/api');
      const events: string[] = [];

      localStorage.setItem('selectedRole', 'software-engineer');
      sessionStorage.setItem('selectedRole', 'software-engineer');
      localStorage.setItem('sb-ai-interviewer-auth-token', '{"access_token":"token-1"}');

      let resolveSignOut!: () => void;
      mockSignOut.mockImplementationOnce(
        () =>
          new Promise<{ error: null }>((resolve) => {
            events.push('signOut:start');
            resolveSignOut = () => {
              events.push('signOut:end');
              resolve({ error: null });
            };
          })
      );

      vi.mocked(api.deleteUserAccount).mockImplementationOnce(async () => {
        events.push('deleteUserAccount');
        return { success: true, message: 'Account deleted' };
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await Promise.resolve();
      });
      expect(result.current.user?.id).toBe('u-del-1');

      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      let storageAtCallback: {
        localRole: string | null;
        sessionRole: string | null;
        authToken: string | null;
      } | null = null;

      const onDeleted = vi.fn(() => {
        events.push('onDeleted');
        storageAtCallback = {
          localRole: localStorage.getItem('selectedRole'),
          sessionRole: sessionStorage.getItem('selectedRole'),
          authToken: localStorage.getItem('sb-ai-interviewer-auth-token'),
        };
      });

      let deletePromise!: Promise<{ success: boolean; message?: string }>;
      await act(async () => {
        deletePromise = result.current.deleteAccount(onDeleted);
        await Promise.resolve();
      });

      // onDeleted must not fire while signOut is still pending.
      expect(events).toEqual(['deleteUserAccount', 'signOut:start']);
      expect(onDeleted).not.toHaveBeenCalled();

      let response!: { success: boolean; message?: string };
      await act(async () => {
        resolveSignOut();
        response = await deletePromise;
      });

      expect(response).toEqual({ success: true, message: 'Account deleted' });
      expect(events).toEqual(['deleteUserAccount', 'signOut:start', 'signOut:end', 'onDeleted']);
      expect(onDeleted).toHaveBeenCalledTimes(1);
      expect(storageAtCallback).toEqual({
        localRole: null,
        sessionRole: null,
        authToken: null,
      });
      expect(consoleErrorSpy).not.toHaveBeenCalled();
      expect(result.current.user).toBeNull();

      consoleErrorSpy.mockRestore();
    });

    it('still clears local auth state and invokes onDeleted once when signOut throws', async () => {
      const mockUser = {
        id: 'u-del-2',
        email: 'delete-err@example.com',
        user_metadata: { full_name: 'Delete Err User' },
      };

      mockGetSession.mockResolvedValueOnce({
        data: { session: { user: mockUser, access_token: 'token-2' } },
        error: null,
      });

      const api = await import('../lib/api');
      const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      localStorage.setItem('selectedRole', 'backend-engineer');
      sessionStorage.setItem('selectedRole', 'backend-engineer');
      localStorage.setItem('sb-ai-interviewer-auth-token', '{"access_token":"token-2"}');

      mockSignOut.mockRejectedValueOnce(new Error('Sign out network failure'));
      vi.mocked(api.deleteUserAccount).mockResolvedValueOnce({
        success: true,
        message: 'Account deleted',
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await Promise.resolve();
      });
      expect(result.current.user?.id).toBe('u-del-2');

      const onDeleted = vi.fn();
      let response!: { success: boolean; message?: string };
      await act(async () => {
        response = await result.current.deleteAccount(onDeleted);
      });

      expect(response).toEqual({ success: true, message: 'Account deleted' });
      expect(localStorage.getItem('selectedRole')).toBeNull();
      expect(sessionStorage.getItem('selectedRole')).toBeNull();
      expect(localStorage.getItem('sb-ai-interviewer-auth-token')).toBeNull();
      expect(result.current.user).toBeNull();
      expect(onDeleted).toHaveBeenCalledTimes(1);
      expect(consoleErrorSpy).not.toHaveBeenCalledWith(
        'Post-deletion navigation failed:',
        expect.anything()
      );

      consoleErrorSpy.mockRestore();
    });

    it('preserves user and does not sign out or invoke onDeleted when deletion API fails', async () => {
      const mockUser = {
        id: 'u-del-3',
        email: 'delete-fail@example.com',
        user_metadata: { full_name: 'Delete Fail User' },
      };

      mockGetSession.mockResolvedValueOnce({
        data: { session: { user: mockUser, access_token: 'token-3' } },
        error: null,
      });

      const api = await import('../lib/api');
      vi.mocked(api.deleteUserAccount).mockRejectedValueOnce({
        response: { status: 500, data: { message: 'Delete failed on server' } },
      });

      const { result } = renderHook(() => useAuth(), { wrapper });

      await act(async () => {
        await Promise.resolve();
      });
      expect(result.current.user?.id).toBe('u-del-3');

      const onDeleted = vi.fn();
      let response!: { success: boolean; message?: string };
      await act(async () => {
        response = await result.current.deleteAccount(onDeleted);
      });

      expect(response).toEqual({ success: false, message: 'Delete failed on server' });
      expect(mockSignOut).not.toHaveBeenCalled();
      expect(onDeleted).not.toHaveBeenCalled();
      expect(result.current.user?.id).toBe('u-del-3');
    });
  });
});
