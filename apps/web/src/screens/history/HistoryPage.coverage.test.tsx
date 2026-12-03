import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { HistoryPage } from './HistoryPage';
import { deleteSession, getSessions } from '../../lib/api';

vi.mock('../../lib/api', () => ({
  getSessions: vi.fn(),
  deleteSession: vi.fn(),
}));

describe('HistoryPage (coverage)', () => {
  afterEach(() => {
    vi.mocked(getSessions).mockReset();
    vi.mocked(deleteSession).mockReset();
  });

  it('keeps the interview and shows an error when the server refuses to delete it', async () => {
    vi.mocked(getSessions).mockResolvedValue({
      success: true,
      data: [
        {
          id: 'session-kept',
          userId: 'u1',
          role: 'software-engineer',
          status: 'ENDED',
          startedAt: '2026-11-02T10:00:00Z',
          endedAt: '2026-11-02T10:30:00Z',
          feedbackStatus: 'ready',
          overallScore: 4.5,
        },
      ],
    } as never);
    vi.mocked(deleteSession).mockResolvedValue({ success: false } as never);

    render(
      <MemoryRouter>
        <HistoryPage />
      </MemoryRouter>,
    );
    const row = await screen.findByTestId('history-session-session-kept');
    fireEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete interview' }));

    expect(await screen.findByText('Failed to delete the interview. Please try again.')).toBeInTheDocument();
    expect(deleteSession).toHaveBeenCalledWith('session-kept');
    expect(screen.getByTestId('history-session-session-kept')).toBeInTheDocument();
  });
});
