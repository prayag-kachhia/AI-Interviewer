import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Login } from './Login';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: null,
    loading: false,
    staySignedIn: false,
    setStaySignedIn: vi.fn(),
    signIn: vi.fn(),
    signUp: vi.fn(),
    signInWithGoogle: vi.fn(),
    signInWithGitHub: vi.fn(),
    resetPasswordForEmail: vi.fn(),
  }),
}));

describe('Login (coverage)', () => {
  it('switches between the sign-in and sign-up forms from the footer link', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
      </MemoryRouter>,
    );
    expect(screen.queryByLabelText('Full Name')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign up now' }));
    expect(screen.getByLabelText('Full Name')).toBeInTheDocument();
    expect(screen.getByText('Already registered?')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.queryByLabelText('Full Name')).not.toBeInTheDocument();
  });
});
