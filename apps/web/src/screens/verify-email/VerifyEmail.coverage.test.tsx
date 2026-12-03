import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { VerifyEmail } from './VerifyEmail';

const mockNavigate = vi.fn();
const mockVerifyOtp = vi.fn();
const mockResendOtp = vi.fn();
let mockUser: { id: string } | null = null;

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ verifyOtp: mockVerifyOtp, resendOtp: mockResendOtp, user: mockUser }),
}));

function renderScreen(entry: string | { pathname: string; state?: unknown; search?: string } = {
  pathname: '/verify-email',
  state: { email: 'candidate@example.com' },
}) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <VerifyEmail />
    </MemoryRouter>,
  );
}

const digits = () => screen.getAllByRole('textbox', { name: /digit/i }) as HTMLInputElement[];

async function typeCode(code: string) {
  for (let i = 0; i < code.length; i++) {
    await act(async () => {
      fireEvent.change(digits()[i], { target: { value: code[i] } });
    });
  }
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /verify email/i }));
  });
}

/** Lets the 60-second resend cooldown run out. */
async function finishCooldown() {
  await act(async () => {
    vi.advanceTimersByTime(61_000);
  });
}

describe('VerifyEmail (coverage)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockNavigate.mockReset();
    mockVerifyOtp.mockReset();
    mockResendOtp.mockReset();
    mockUser = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('redirects a signed-in user to the dashboard when a role is already chosen', () => {
    localStorage.setItem('selectedRole', 'backend');
    mockUser = { id: 'u1' };
    renderScreen();
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('redirects a signed-in user without a role to new-interview', () => {
    mockUser = { id: 'u1' };
    renderScreen();
    expect(mockNavigate).toHaveBeenCalledWith('/new-interview');
  });

  it('reads the email from the query string and shows the message passed in state', () => {
    renderScreen({
      pathname: '/verify-email',
      search: '?email=query@example.com',
      state: { message: 'Check your inbox for a code.' },
    });
    expect(screen.getByText('query@example.com')).toBeInTheDocument();
    expect(screen.getByText('Check your inbox for a code.')).toBeInTheDocument();
  });

  it('moves focus between boxes with the arrow keys and Backspace', async () => {
    renderScreen();
    expect(digits()[0]).toHaveFocus();

    await typeCode('12');
    expect(digits()[2]).toHaveFocus();

    // Backspace on an empty box clears the previous one and moves back.
    fireEvent.keyDown(digits()[2], { key: 'Backspace' });
    expect(digits()[1]).toHaveValue('');
    expect(digits()[1]).toHaveFocus();

    // Backspace on a filled box clears it in place.
    fireEvent.keyDown(digits()[0], { key: 'Backspace' });
    expect(digits()[0]).toHaveValue('');

    // Backspace on the first empty box does nothing.
    fireEvent.keyDown(digits()[0], { key: 'Backspace' });
    expect(digits()[0]).toHaveValue('');

    fireEvent.keyDown(digits()[0], { key: 'ArrowRight' });
    expect(digits()[1]).toHaveFocus();
    fireEvent.keyDown(digits()[1], { key: 'ArrowLeft' });
    expect(digits()[0]).toHaveFocus();
    // Arrows stop at either end, and other keys are ignored.
    fireEvent.keyDown(digits()[0], { key: 'ArrowLeft' });
    fireEvent.keyDown(digits()[5], { key: 'ArrowRight' });
    fireEvent.keyDown(digits()[3], { key: 'Tab' });
    expect(digits()[0]).toHaveFocus();
  });

  it('keeps only digits when typing and ignores a paste with no digits', async () => {
    renderScreen();
    await act(async () => {
      fireEvent.change(digits()[0], { target: { value: 'a' } });
    });
    expect(digits()[0]).toHaveValue('');

    await act(async () => {
      fireEvent.paste(digits()[0], { clipboardData: { getData: () => 'abc-def' } });
    });
    expect(digits().map((d) => d.value)).toEqual(['', '', '', '', '', '']);

    // A short paste fills what it can and focuses the next empty box.
    await act(async () => {
      fireEvent.paste(digits()[0], { clipboardData: { getData: () => '12' } });
    });
    expect(digits().map((d) => d.value)).toEqual(['1', '2', '', '', '', '']);
    expect(digits()[2]).toHaveFocus();
  });

  it('rejects an invalid email when saving it and accepts a valid one', async () => {
    renderScreen('/verify-email');
    const emailInput = screen.getByRole('textbox', { name: /email address/i });

    fireEvent.change(emailInput, { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(screen.getByText('Please enter a valid email format.')).toBeInTheDocument();

    fireEvent.change(emailInput, { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));
    expect(screen.queryByText('Please enter a valid email format.')).not.toBeInTheDocument();
    expect(screen.getByText('new@example.com')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /change/i }));
    expect(screen.getByRole('textbox', { name: /email address/i })).toHaveValue('new@example.com');
  });

  it('refuses to verify when the email is invalid', async () => {
    renderScreen({ pathname: '/verify-email', state: { email: 'bad email@example.com' } });
    await typeCode('123456');
    await submit();
    expect(screen.getByText('Email address must not contain spaces.')).toBeInTheDocument();
    expect(mockVerifyOtp).not.toHaveBeenCalled();
  });

  it('asks for all six digits before verifying', async () => {
    renderScreen();
    await typeCode('123456');
    fireEvent.keyDown(digits()[5], { key: 'Backspace' });
    // The submit button is disabled, so submit the form directly.
    await act(async () => {
      fireEvent.submit(screen.getByRole('button', { name: /verify email/i }).closest('form')!);
    });
    expect(screen.getByText('Please enter all 6 digits of your verification code.')).toBeInTheDocument();
    expect(mockVerifyOtp).not.toHaveBeenCalled();
  });

  it('navigates to the dashboard after a successful verification when a role is chosen', async () => {
    localStorage.setItem('selectedRole', 'frontend');
    mockVerifyOtp.mockResolvedValue({ success: true });
    renderScreen();
    await typeCode('123456');
    await submit();

    expect(mockVerifyOtp).toHaveBeenCalledWith('candidate@example.com', '123456');
    expect(screen.getByText(/email verified successfully/i)).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('navigates to a new interview after a successful verification when no role is chosen', async () => {
    mockVerifyOtp.mockResolvedValue({ success: true });
    renderScreen();
    await typeCode('123456');
    await submit();
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    expect(mockNavigate).toHaveBeenCalledWith('/new-interview');
  });

  it('shows the error from a failed verification, or a default one', async () => {
    mockVerifyOtp.mockResolvedValueOnce({ success: false, message: 'Code expired.' });
    mockVerifyOtp.mockResolvedValueOnce({ success: false });
    renderScreen();
    await typeCode('123456');

    await submit();
    expect(screen.getByText('Code expired.')).toBeInTheDocument();

    await submit();
    expect(screen.getByText('Invalid or expired verification code.')).toBeInTheDocument();
  });

  it('shows the thrown error message, or a default one, when verification throws', async () => {
    mockVerifyOtp.mockRejectedValueOnce(new Error('Network down'));
    mockVerifyOtp.mockRejectedValueOnce({});
    renderScreen();
    await typeCode('123456');

    await submit();
    expect(screen.getByText('Network down')).toBeInTheDocument();

    await submit();
    expect(screen.getByText('An unexpected error occurred during verification.')).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('counts down and then resends a code, restarting the cooldown', async () => {
    mockResendOtp.mockResolvedValueOnce({ success: true, message: 'Sent again.' });
    mockResendOtp.mockResolvedValueOnce({ success: true });
    renderScreen();
    expect(screen.getByRole('button', { name: /resend code in 60s/i })).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole('button', { name: /resend code in 59s/i })).toBeDisabled();

    await finishCooldown();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /resend verification code/i }));
    });
    expect(mockResendOtp).toHaveBeenCalledWith('candidate@example.com');
    expect(screen.getByText('Sent again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resend code in 60s/i })).toBeDisabled();

    await finishCooldown();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /resend verification code/i }));
    });
    expect(screen.getByText('A new verification code has been sent.')).toBeInTheDocument();
  });

  it('shows a spinner while resending', async () => {
    let finish: (value: { success: boolean }) => void = () => {};
    mockResendOtp.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    renderScreen();
    await finishCooldown();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /resend verification code/i }));
    });
    expect(screen.getByText('Sending code...')).toBeInTheDocument();
    expect(digits()[0]).toBeDisabled();

    await act(async () => {
      finish({ success: true });
    });
    expect(screen.queryByText('Sending code...')).not.toBeInTheDocument();
  });

  it('shows resend failures and thrown errors', async () => {
    mockResendOtp.mockResolvedValueOnce({ success: false, message: 'Too many requests.' });
    mockResendOtp.mockResolvedValueOnce({ success: false });
    mockResendOtp.mockRejectedValueOnce(new Error('Offline'));
    mockResendOtp.mockRejectedValueOnce({});
    renderScreen();
    await finishCooldown();
    const resend = () => screen.getByRole('button', { name: /resend verification code/i });

    await act(async () => fireEvent.click(resend()));
    expect(screen.getByText('Too many requests.')).toBeInTheDocument();

    await act(async () => fireEvent.click(resend()));
    expect(screen.getByText('Failed to resend verification code.')).toBeInTheDocument();

    await act(async () => fireEvent.click(resend()));
    expect(screen.getByText('Offline')).toBeInTheDocument();

    await act(async () => fireEvent.click(resend()));
    expect(screen.getByText('Failed to resend verification code.')).toBeInTheDocument();
  });

  it('does not resend to an invalid email', async () => {
    renderScreen({ pathname: '/verify-email', state: { email: 'two@@example.com' } });
    await finishCooldown();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /resend verification code/i }));
    });
    expect(screen.getByText('Please enter a valid email address with a single @ symbol.')).toBeInTheDocument();
    expect(mockResendOtp).not.toHaveBeenCalled();
  });
});
