import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();

vi.mock('./lib/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      onAuthStateChange: (cb: unknown) => mockOnAuthStateChange(cb),
      getUserIdentities: vi.fn().mockResolvedValue({ data: { identities: [] }, error: null }),
    },
  },
}));

vi.mock('./lib/api', () => ({
  getMe: vi.fn().mockResolvedValue({
    success: true,
    data: {
      id: 'u1',
      supabaseUserId: 'sb-1',
      email: 'candidate@example.com',
      name: 'Candidate',
      isAdmin: false,
      githubUsername: null,
    },
  }),
  deleteUserAccount: vi.fn().mockResolvedValue({ success: true, message: 'Account deleted' }),
  getLatestResume: vi.fn().mockResolvedValue({ success: false }),
  getSessions: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));

describe('App routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  it('renders the 404 page for unknown URLs', async () => {
    window.history.pushState({}, '', '/this-route-does-not-exist');
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /404 — Page Not Found/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to home/i })).toHaveAttribute('href', '/');
  });

  it('renders the landing page at /', async () => {
    window.history.pushState({}, '', '/');
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /practice interviews out loud/i })
    ).toBeInTheDocument();
  });

  it('renders the login page at /login', async () => {
    window.history.pushState({}, '', '/login');
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /welcome back/i })
    ).toBeInTheDocument();
  });

  it('keeps protected routes working for signed-in users and redirects signed-out visitors', async () => {
    window.history.pushState({}, '', '/dashboard');
    const { unmount } = render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /welcome back/i })
    ).toBeInTheDocument();
    unmount();

    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          access_token: 'token',
          user: { id: 'sb-1', email: 'candidate@example.com', user_metadata: { full_name: 'Candidate' } },
        },
      },
      error: null,
    });
    window.history.pushState({}, '', '/dashboard');
    render(<App />);

    expect(
      await screen.findByRole('heading', { level: 1, name: /good to see you, candidate/i })
    ).toBeInTheDocument();
  });
});
