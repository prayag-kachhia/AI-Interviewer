import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { useAuthForm } from './useAuthForm';

const auth = {
  signIn: vi.fn(),
  signUp: vi.fn(),
  signInWithGoogle: vi.fn(),
  signInWithGitHub: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  user: null,
  staySignedIn: false,
  setStaySignedIn: vi.fn(),
};
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }));

const wrapper = ({ children }: { children: React.ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;
const STRONG = 'Str0ng!P@ss2026#';

beforeEach(() => {
  auth.signIn.mockReset();
  auth.signUp.mockReset();
  auth.signInWithGoogle.mockReset();
  auth.signInWithGitHub.mockReset();
  auth.setStaySignedIn.mockReset();
});

/** Fills the sign-up form, then submits it. */
async function submitSignUp(fields: { email?: string; password?: string; confirm?: string }) {
  const { result } = renderHook(() => useAuthForm(), { wrapper });
  act(() => {
    result.current.switchMode('signup');
    result.current.setName('Jane Doe');
    result.current.setEmail(fields.email ?? 'jane@example.com');
    result.current.setPassword(fields.password ?? STRONG);
    result.current.setConfirmPassword(fields.confirm ?? STRONG);
  });
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });
  return result.current;
}

it('blocks an empty email and never calls the API', async () => {
  const { result } = renderHook(() => useAuthForm(), { wrapper });
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.error).not.toBe('');
  expect(auth.signIn).not.toHaveBeenCalled();
});

it('blocks sign-up when the passwords do not match', async () => {
  const form = await submitSignUp({ confirm: 'Different1!Pass' });
  expect(form.passwordsMatch).toBe(false);
  expect(form.isSignUpValid).toBe(false);
  expect(form.error).toBe('Passwords do not match.');
  expect(auth.signUp).not.toHaveBeenCalled();
});

it('blocks sign-up with a weak password', async () => {
  const form = await submitSignUp({ password: 'abc', confirm: 'abc' });
  expect(form.error).toBe('Password does not meet all security requirements.');
  expect(auth.signUp).not.toHaveBeenCalled();
});

it('signs up with a strong, matching password', async () => {
  auth.signUp.mockResolvedValue({ success: true, needsVerification: false, message: 'Check your inbox.' });
  const form = await submitSignUp({});
  expect(form.isSignUpValid).toBe(true);
  expect(auth.signUp).toHaveBeenCalledWith('Jane Doe', 'jane@example.com', STRONG);
  expect(form.successMsg).toBe('Check your inbox.');
});

it('defaults staySignedIn to false and toggles via handleStaySignedInChange', () => {
  const { result } = renderHook(() => useAuthForm(), { wrapper });
  expect(result.current.staySignedIn).toBe(false);

  act(() => {
    result.current.handleStaySignedInChange(true);
  });
  expect(result.current.staySignedIn).toBe(true);
  expect(auth.setStaySignedIn).toHaveBeenCalledWith(true);

  act(() => {
    result.current.handleStaySignedInChange(false);
  });
  expect(result.current.staySignedIn).toBe(false);
  expect(auth.setStaySignedIn).toHaveBeenCalledWith(false);
});

it('passes staySignedIn to signIn during logIn', async () => {
  auth.signIn.mockResolvedValue({ success: true });
  const { result } = renderHook(() => useAuthForm(), { wrapper });

  act(() => {
    result.current.setEmail('candidate@example.com');
    result.current.setPassword('Password123!');
    result.current.handleStaySignedInChange(true);
  });

  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });

  expect(auth.signIn).toHaveBeenCalledWith('candidate@example.com', 'Password123!', true);
});

it('passes staySignedIn to signInWithGoogle during continueWithGoogle', async () => {
  auth.signInWithGoogle.mockResolvedValue({ success: true });
  const { result } = renderHook(() => useAuthForm(), { wrapper });

  act(() => {
    result.current.handleStaySignedInChange(true);
  });

  await act(async () => {
    await result.current.continueWithGoogle();
  });

  expect(auth.signInWithGoogle).toHaveBeenCalledWith(true);
});

it('passes staySignedIn to signInWithGitHub during continueWithGitHub', async () => {
  auth.signInWithGitHub.mockResolvedValue({ success: true });
  const { result } = renderHook(() => useAuthForm(), { wrapper });

  act(() => {
    result.current.handleStaySignedInChange(true);
  });

  await act(async () => {
    await result.current.continueWithGitHub();
  });

  expect(auth.signInWithGitHub).toHaveBeenCalledWith(true);
});

it('sets error when continueWithGitHub fails', async () => {
  auth.signInWithGitHub.mockResolvedValue({ success: false, message: 'GitHub OAuth error' });
  const { result } = renderHook(() => useAuthForm(), { wrapper });

  await act(async () => {
    await result.current.continueWithGitHub();
  });

  expect(result.current.error).toBe('GitHub OAuth error');
  expect(result.current.githubLoading).toBe(false);
});

it('handles OAuth errors in query/hash, location state, switchMode, and showForgot', async () => {
  localStorage.clear();
  const stateWrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter
      initialEntries={[
        {
          pathname: '/login',
          state: { mode: 'signup', message: 'Please finish signing up.' },
        },
      ]}
    >
      {children}
    </MemoryRouter>
  );

  const { result } = renderHook(() => useAuthForm(), { wrapper: stateWrapper });
  expect(result.current.mode).toBe('signup');
  expect(result.current.successMsg).toBe('Please finish signing up.');

  const oauthWrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter
      initialEntries={[
        {
          pathname: '/login',
          search: '?error=access_denied',
          hash: '#error_description=User+cancelled%20login',
        },
      ]}
    >
      {children}
    </MemoryRouter>
  );
  const oauthHook = renderHook(() => useAuthForm(), { wrapper: oauthWrapper });
  expect(oauthHook.result.current.error).toBe('User cancelled login');

  // Switching to same mode is a no-op
  act(() => {
    oauthHook.result.current.switchMode('signin');
  });
  expect(oauthHook.result.current.error).toBe('User cancelled login');

  // Switching to signup clears error and forgot state
  act(() => {
    oauthHook.result.current.showForgot(true);
    oauthHook.result.current.switchMode('signup');
  });
  expect(oauthHook.result.current.mode).toBe('signup');
  expect(oauthHook.result.current.forgot).toBe(false);
  expect(oauthHook.result.current.error).toBe('');

  // Hash without error_description falls back to error code
  const codeOnlyWrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={['/login#error=server_error']}>
      {children}
    </MemoryRouter>
  );
  const codeHook = renderHook(() => useAuthForm(), { wrapper: codeOnlyWrapper });
  expect(codeHook.result.current.error).toBe('Authentication error: server_error');
});

it('covers sendResetLink validation, success, failure, and thrown errors', async () => {
  auth.resetPasswordForEmail.mockReset();
  const { result } = renderHook(() => useAuthForm(), { wrapper });

  await act(async () => {
    await result.current.sendResetLink({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.error).not.toBe('');
  expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();

  act(() => {
    result.current.setEmail('candidate@example.com');
  });
  auth.resetPasswordForEmail.mockResolvedValueOnce({ success: true });
  await act(async () => {
    await result.current.sendResetLink({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.successMsg).toContain('password reset link');

  auth.resetPasswordForEmail.mockResolvedValueOnce({ success: false });
  await act(async () => {
    await result.current.sendResetLink({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.error).toBe('Failed to send password reset email');

  auth.resetPasswordForEmail.mockRejectedValueOnce(new Error('Reset network error'));
  await act(async () => {
    await result.current.sendResetLink({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.error).toBe('Reset network error');
});

it('covers Google/GitHub error fallbacks, sign-up edge cases, logIn verification, and submit exceptions', async () => {
  localStorage.setItem('selectedRole', 'software-engineer');
  const { result } = renderHook(() => useAuthForm(), { wrapper });

  auth.signInWithGoogle.mockResolvedValueOnce({ success: false });
  await act(async () => {
    await result.current.continueWithGoogle();
  });
  expect(result.current.error).toBe('Failed to start Google sign-in');

  auth.signInWithGoogle.mockRejectedValueOnce(new Error('Google popup blocked'));
  await act(async () => {
    await result.current.continueWithGoogle();
  });
  expect(result.current.error).toBe('Google popup blocked');

  auth.signInWithGitHub.mockRejectedValueOnce(new Error('GitHub network down'));
  await act(async () => {
    await result.current.continueWithGitHub();
  });
  expect(result.current.error).toBe('GitHub network down');

  // logIn unverified & fallback error
  act(() => {
    result.current.setEmail('unverified@example.com');
    result.current.setPassword('Secret123!');
  });
  auth.signIn.mockResolvedValueOnce({ success: false, needsVerification: true });
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.unverifiedEmail).toBe('unverified@example.com');
  expect(result.current.error).toBe('Invalid credentials');

  // submit thrown exception
  auth.signIn.mockRejectedValueOnce(new Error('Unexpected crash'));
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.error).toBe('Unexpected crash');

  // signUp: missing name, failure, needsVerification, and direct success
  act(() => {
    result.current.switchMode('signup');
    result.current.setName('   ');
    result.current.setEmail('jane@example.com');
    result.current.setPassword(STRONG);
    result.current.setConfirmPassword(STRONG);
  });
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.error).toBe('Please provide your full name.');

  act(() => {
    result.current.setName('Jane Doe');
  });
  auth.signUp.mockResolvedValueOnce({ success: false });
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.error).toBe('Registration failed');

  auth.signUp.mockResolvedValueOnce({ success: true, needsVerification: true, message: 'Verify code' });
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });

  auth.signUp.mockResolvedValueOnce({ success: true, needsVerification: false });
  await act(async () => {
    await result.current.submit({ preventDefault() {} } as React.FormEvent);
  });
  expect(result.current.loading).toBe(false);
  localStorage.clear();
});
