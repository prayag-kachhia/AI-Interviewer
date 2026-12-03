import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { Profile } from './Profile';
import * as api from '../../lib/api';

vi.mock('../../lib/api', () => ({
  getLatestResume: vi.fn(),
  exportMyData: vi.fn(),
  getMyGithubContributions: vi.fn(),
}));

const mockNavigate = vi.fn();
const mockRefreshIdentities = vi.fn();

vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof import('react-router')>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'u1', name: 'John Candidate', email: 'john@example.com', identities: [] },
    deleteAccount: vi.fn(),
    linkGitHubIdentity: vi.fn(),
    refreshIdentities: mockRefreshIdentities,
  }),
}));

const UNLINKED = {
  linked: false,
  login: null,
  pending: false,
  fetchedAt: null,
  meaningfulCount: 0,
  repoCount: 0,
  repositories: [],
  contributions: [],
};

const RESUME = {
  success: true,
  data: {
    resumeId: 'r1',
    fileName: 'cv.pdf',
    createdAt: '2026-03-01T12:00:00Z',
    source: 'ai',
    profile: { name: 'John Candidate', email: 'john@example.com', skills: ['TypeScript'] },
  },
};

function renderProfile() {
  return render(
    <MemoryRouter>
      <Profile />
    </MemoryRouter>,
  );
}

const downloadButton = () => screen.getByRole('button', { name: /download my data/i });

describe('Profile (coverage)', () => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  beforeEach(() => {
    mockNavigate.mockReset();
    mockRefreshIdentities.mockReset();
    vi.mocked(api.getMyGithubContributions).mockReset().mockResolvedValue(UNLINKED as never);
    vi.mocked(api.getLatestResume).mockReset().mockResolvedValue(RESUME as never);
    vi.mocked(api.exportMyData).mockReset();
  });

  afterEach(() => {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
  });

  it('goes back to the dashboard from a loaded profile', async () => {
    renderProfile();
    fireEvent.click(await screen.findByRole('button', { name: /back to dashboard/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('shows a generic message when the profile cannot be loaded and links to the dashboard', async () => {
    vi.mocked(api.getLatestResume).mockResolvedValue({ success: false } as never);
    renderProfile();
    expect(await screen.findByText('No Profile Found')).toBeInTheDocument();
    expect(screen.getByText('We could not find a candidate profile for your account.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /go to dashboard to upload/i }));
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
  });

  it('falls back to the generic message when loading the profile throws', async () => {
    vi.mocked(api.getLatestResume).mockRejectedValue({ response: { status: 500, data: { message: 'DB down' } } });
    renderProfile();
    expect(await screen.findByText('We could not find a candidate profile for your account.')).toBeInTheDocument();
  });

  it('shows an OAuth error from the URL and removes it from the address bar', async () => {
    window.history.replaceState({}, '', '/profile?error=access_denied&error_description=GitHub+link+was+cancelled');
    renderProfile();
    expect(await screen.findByText('GitHub link was cancelled')).toBeInTheDocument();
    expect(window.location.search).toBe('');
    expect(mockRefreshIdentities).toHaveBeenCalled();
  });

  it('retries loading GitHub contributions after a failure', async () => {
    vi.mocked(api.getMyGithubContributions)
      .mockRejectedValueOnce({ response: { data: { message: 'GitHub is rate limited' } } })
      .mockRejectedValueOnce(new Error('Still offline'))
      .mockRejectedValueOnce({})
      .mockResolvedValueOnce(UNLINKED as never);
    renderProfile();
    expect(await screen.findByText('GitHub is rate limited')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Still offline')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Failed to load GitHub contributions.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText(/github is not linked to your account/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('downloads the data export as a JSON file and frees the object URL', async () => {
    const blob = new Blob(['{}'], { type: 'application/json' });
    vi.mocked(api.exportMyData).mockResolvedValue(blob as never);
    const create = vi.fn(() => 'blob:export');
    const revoke = vi.fn();
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    const clicked: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href });
    });

    renderProfile();
    fireEvent.click(await screen.findByRole('button', { name: /download my data/i }));

    await waitFor(() => expect(clicked).toEqual([{ download: 'my-data-export.json', href: 'blob:export' }]));
    expect(create).toHaveBeenCalledWith(blob);
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:export'), { timeout: 2500 });
  });

  it('shows the message from a JSON error blob when the export fails', async () => {
    vi.mocked(api.exportMyData).mockRejectedValue({
      response: { data: new Blob([JSON.stringify({ message: 'Export limit reached' })]) },
    });
    renderProfile();
    fireEvent.click(await screen.findByRole('button', { name: /download my data/i }));
    expect(await screen.findByText('Export limit reached')).toBeInTheDocument();
  });

  it('keeps the default export error for unreadable or message-less error bodies', async () => {
    vi.mocked(api.exportMyData)
      .mockRejectedValueOnce({ response: { data: new Blob(['not json']) } })
      .mockRejectedValueOnce({ response: { data: new Blob([JSON.stringify({})]) } })
      .mockRejectedValueOnce({ response: { data: { message: 'Server busy' } } })
      .mockRejectedValueOnce(new Error('Network Error'));
    renderProfile();
    const defaultMessage = 'Failed to download your data. Please try again.';

    fireEvent.click(await screen.findByRole('button', { name: /download my data/i }));
    expect(await screen.findByText(defaultMessage)).toBeInTheDocument();

    await waitFor(() => expect(downloadButton()).toBeEnabled());
    fireEvent.click(downloadButton());
    await waitFor(() => expect(api.exportMyData).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(defaultMessage)).toBeInTheDocument();

    await waitFor(() => expect(downloadButton()).toBeEnabled());
    fireEvent.click(downloadButton());
    expect(await screen.findByText('Server busy')).toBeInTheDocument();

    await waitFor(() => expect(downloadButton()).toBeEnabled());
    fireEvent.click(downloadButton());
    expect(await screen.findByText(defaultMessage)).toBeInTheDocument();
  });
});
