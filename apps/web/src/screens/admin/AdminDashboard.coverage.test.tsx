import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AdminDashboard } from './AdminDashboard';
import { getAdminStats } from '../../lib/api';

vi.mock('../../lib/api', () => ({
  getAdminStats: vi.fn(),
}));

function stats(dates: unknown[]) {
  return {
    totalUsers: 12,
    interviewsPast14Days: dates.map((date, i) => ({ date, count: i + 1 })),
    feedbackCounts: { ready: 3, failed: 1 },
    averageScoresByRole: [],
  };
}

async function renderDashboard() {
  const view = render(
    <MemoryRouter>
      <AdminDashboard />
    </MemoryRouter>,
  );
  await act(async () => {});
  return view;
}

describe('AdminDashboard (coverage)', () => {
  beforeEach(() => {
    vi.mocked(getAdminStats).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows an error with a retry when the stats request is refused, and recovers on retry', async () => {
    vi.mocked(getAdminStats)
      .mockResolvedValueOnce({ success: false } as never)
      .mockResolvedValueOnce({ success: true, data: stats(['2026-11-04']) } as never);
    await renderDashboard();
    expect(screen.getByText('Failed to retrieve platform statistics.')).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(screen.queryByTestId('admin-error')).not.toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('still renders when the server sends a malformed trend date', async () => {
    vi.mocked(getAdminStats).mockResolvedValue({ success: true, data: stats([null, '2026-11-05']) } as never);
    await renderDashboard();
    expect(screen.queryByTestId('admin-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('interview-trend-chart-container')).toBeInTheDocument();
  });
});
