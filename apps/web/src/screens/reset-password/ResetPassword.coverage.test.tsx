import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { ResetPassword } from './ResetPassword';

const STRONG = 'Str0ng!P@ss2026#';

const mockNavigate = vi.fn();
const mockUpdatePassword = vi.fn();
const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
let mockConfigured = true;
let mockUser: { id: string; email: string } | null = null;

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, updatePassword: mockUpdatePassword }),
}));

vi.mock('../../lib/supabase', () => ({
  get isSupabaseConfigured() {
    return mockConfigured;
  },
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: unknown) => mockOnAuthStateChange(cb),
    },
  },
}));

type AuthCallback = (event: string, session: unknown) => void;

async function renderScreen() {
  const view = render(
    <MemoryRouter>
      <ResetPassword />
    </MemoryRouter>,
  );
  await act(async () => {});
  return view;
}

function fillPasswords(password: string, confirm: string) {
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: password } });
  fireEvent.change(screen.getByLabelText('Confirm New Password'), { target: { value: confirm } });
}

async function submitForm() {
  await act(async () => {
    fireEvent.submit(screen.getByRole('button', { name: /update password/i }).closest('form')!);
  });
}

describe('ResetPassword (coverage)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockConfigured = true;
    mockUser = null;
    mockNavigate.mockReset();
    mockUpdatePassword.mockReset();
    mockGetSession.mockReset().mockResolvedValue({ data: { session: { access_token: 't' } } });
    mockOnAuthStateChange.mockReset().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('explains that Supabase is not configured', async () => {
    mockConfigured = false;
    mockUser = { id: 'u1', email: 'a@example.com' };
    await renderScreen();
    expect(screen.getByText('Supabase is not configured.')).toBeInTheDocument();
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it('shows the error thrown while checking the link, or a default one', async () => {
    mockUser = { id: 'u1', email: 'a@example.com' };
    mockGetSession.mockRejectedValueOnce(new Error('Link check failed'));
    const first = await renderScreen();
    expect(screen.getByText('Link check failed')).toBeInTheDocument();
    first.unmount();

    mockGetSession.mockRejectedValueOnce({});
    await renderScreen();
    expect(screen.getByText('Failed to verify reset link')).toBeInTheDocument();
  });

  it('accepts a recovery event that arrives after the page loads', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    await renderScreen();
    expect(screen.getByText('Verifying your reset link...')).toBeInTheDocument();

    const callback = mockOnAuthStateChange.mock.calls[0][0] as AuthCallback;
    // Unrelated events without a session are ignored.
    await act(async () => callback('TOKEN_REFRESHED', null));
    expect(screen.getByText('Verifying your reset link...')).toBeInTheDocument();

    await act(async () => callback('PASSWORD_RECOVERY', null));
    expect(screen.getByLabelText('New Password')).toBeInTheDocument();
  });

  it('accepts a session from a later auth event', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    await renderScreen();
    const callback = mockOnAuthStateChange.mock.calls[0][0] as AuthCallback;
    await act(async () => callback('SIGNED_IN', { access_token: 't' }));
    expect(screen.getByLabelText('New Password')).toBeInTheDocument();
  });

  it('treats the link as expired when nothing arrives within 1.5 seconds', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });
    await renderScreen();
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByText(/this password reset link is invalid or has expired/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /back to sign in/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/login', { state: { mode: 'signin' } });
  });

  it('ignores the session check and auth events after unmounting', async () => {
    let resolveSession: (value: unknown) => void = () => {};
    mockGetSession.mockReturnValueOnce(new Promise((r) => (resolveSession = r)));
    const view = await renderScreen();
    view.unmount();
    await act(async () => resolveSession({ data: { session: { access_token: 't' } } }));

    // A null session after unmount still subscribes, but the callback and the timer do nothing.
    mockGetSession.mockReturnValueOnce(new Promise((r) => (resolveSession = r)));
    const second = await renderScreen();
    second.unmount();
    await act(async () => resolveSession({ data: { session: null } }));
    const callback = mockOnAuthStateChange.mock.calls[0][0] as AuthCallback;
    await act(async () => {
      callback('PASSWORD_RECOVERY', null);
      vi.advanceTimersByTime(1500);
    });
    expect(screen.queryByLabelText('New Password')).not.toBeInTheDocument();
  });

  it('ignores a failed session check after unmounting', async () => {
    let rejectSession: (reason: unknown) => void = () => {};
    mockGetSession.mockReturnValueOnce(new Promise((_r, j) => (rejectSession = j)));
    const view = await renderScreen();
    view.unmount();
    await act(async () => rejectSession(new Error('late')));
    expect(screen.queryByText('late')).not.toBeInTheDocument();
  });

  it('blocks a weak or mismatched password even if the form is submitted', async () => {
    await renderScreen();
    fillPasswords('weakpass', 'weakpass');
    await submitForm();
    expect(screen.getByText('Please choose a password that meets all security requirements.')).toBeInTheDocument();

    fillPasswords(STRONG, `${STRONG}x`);
    await submitForm();
    expect(screen.getAllByText('Passwords do not match.').length).toBeGreaterThanOrEqual(2);
    expect(mockUpdatePassword).not.toHaveBeenCalled();
  });

  it('redirects to sign in 1.8 seconds after a successful reset', async () => {
    mockUpdatePassword.mockResolvedValue({ success: true });
    await renderScreen();
    fillPasswords(STRONG, STRONG);
    await submitForm();
    expect(mockUpdatePassword).toHaveBeenCalledWith(STRONG);
    expect(screen.getByText(/your password has been reset successfully/i)).toBeInTheDocument();
    expect(screen.getByLabelText('New Password')).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1800);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/login', {
      state: {
        message: 'Your password has been updated. Please sign in with your new password.',
        mode: 'signin',
      },
    });
  });

  it('shows a spinner while the password is being updated', async () => {
    let finish: (value: unknown) => void = () => {};
    mockUpdatePassword.mockReturnValueOnce(new Promise((r) => (finish = r)));
    await renderScreen();
    fillPasswords(STRONG, STRONG);
    await submitForm();
    expect(screen.getByText('Updating password...')).toBeInTheDocument();
    await act(async () => finish({ success: false }));
    expect(screen.getByText('Failed to reset password. Please try again.')).toBeInTheDocument();
  });

  it('shows the thrown error, or a default one, when the update throws', async () => {
    mockUpdatePassword.mockRejectedValueOnce(new Error('Session expired')).mockRejectedValueOnce({});
    await renderScreen();
    fillPasswords(STRONG, STRONG);
    await submitForm();
    expect(screen.getByText('Session expired')).toBeInTheDocument();
    await submitForm();
    expect(screen.getByText('An unexpected error occurred.')).toBeInTheDocument();
  });
});
