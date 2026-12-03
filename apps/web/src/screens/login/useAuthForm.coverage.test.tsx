import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthForm } from './useAuthForm';

const mockNavigate = vi.fn();
const auth = {
  user: null,
  staySignedIn: false,
  setStaySignedIn: vi.fn(),
  signIn: vi.fn(),
  signUp: vi.fn(),
  signInWithGoogle: vi.fn(),
  signInWithGitHub: vi.fn(),
  resetPasswordForEmail: vi.fn(),
};

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => mockNavigate,
}));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));

const wrapper = ({ children }: { children: React.ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;
const event = { preventDefault() {} } as React.FormEvent;

function renderForm() {
  const hook = renderHook(() => useAuthForm(), { wrapper });
  act(() => {
    hook.result.current.setEmail('ada@example.com');
    hook.result.current.setPassword('pw');
  });
  return hook;
}

describe('useAuthForm (coverage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('goes to the dashboard after sign-in when a role is already chosen', async () => {
    localStorage.setItem('selectedRole', 'backend');
    auth.signIn.mockResolvedValue({ success: true });
    const { result } = renderForm();
    await act(async () => result.current.submit(event));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('remembers an unverified email when sign-in asks for verification', async () => {
    auth.signIn.mockResolvedValue({ success: false, needsVerification: true, message: 'Please verify your email.' });
    const { result } = renderForm();
    await act(async () => result.current.submit(event));
    expect(result.current.unverifiedEmail).toBe('ada@example.com');
    expect(result.current.error).toBe('Please verify your email.');
  });

  it('falls back to default messages when sign-in, reset, Google or GitHub throw without one', async () => {
    auth.signIn.mockRejectedValue({});
    auth.resetPasswordForEmail.mockRejectedValue({});
    auth.signInWithGoogle.mockRejectedValue({});
    auth.signInWithGitHub.mockRejectedValueOnce({}).mockResolvedValueOnce({ success: false });
    const { result } = renderForm();

    await act(async () => result.current.submit(event));
    expect(result.current.error).toBe('An unexpected error occurred');

    await act(async () => result.current.continueWithGoogle());
    expect(result.current.error).toBe('An unexpected error occurred during Google sign-in');
    expect(result.current.googleLoading).toBe(false);

    await act(async () => result.current.continueWithGitHub());
    expect(result.current.error).toBe('An unexpected error occurred during GitHub sign-in');

    await act(async () => result.current.continueWithGitHub());
    expect(result.current.error).toBe('Failed to start GitHub sign-in');
    expect(result.current.githubLoading).toBe(false);

    await act(async () => result.current.sendResetLink(event));
    expect(result.current.error).toBe('An unexpected error occurred');
    expect(result.current.forgotLoading).toBe(false);
  });
});
