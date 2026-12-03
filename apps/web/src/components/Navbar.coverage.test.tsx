import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Navbar } from './Navbar';

const mockNavigate = vi.fn();
const signOut = vi.fn();

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useNavigate: () => mockNavigate,
}));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'ada@example.com', name: 'Ada Lovelace' }, signOut }),
}));
vi.mock('../context/ThemeContext', async (importActual) => ({
  ...(await importActual<typeof import('../context/ThemeContext')>()),
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}));

describe('Navbar (coverage)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a failed sign-out and stays on the page', async () => {
    const failure = new Error('Network down');
    signOut.mockRejectedValueOnce(failure);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Navbar />
      </MemoryRouter>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    });
    expect(consoleError).toHaveBeenCalledWith('Logout error:', failure);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});
