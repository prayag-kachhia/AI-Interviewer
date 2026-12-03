import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { formatSpeaker, ResultsScreen } from './ResultsScreen';
import { getFeedback, getSession, updateSessionKeep } from '../../lib/api';

vi.mock('../../lib/api', () => ({
  getFeedback: vi.fn(),
  getSession: vi.fn(),
  retryFeedback: vi.fn(),
  deleteSession: vi.fn(),
  updateSessionKeep: vi.fn(),
}));

const READY = { sessionId: 's1', status: 'ready', summary: 'Solid answers.', scores: [] };

async function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/interview/:sessionId/feedback" element={<ResultsScreen />} />
        <Route path="/results" element={<ResultsScreen />} />
        <Route path="/dashboard" element={<p>Dashboard page</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {});
}

describe('ResultsScreen (coverage)', () => {
  beforeEach(() => {
    vi.mocked(getFeedback).mockReset().mockResolvedValue(READY as never);
    vi.mocked(getSession).mockReset().mockResolvedValue({ success: true, data: { keep: false, turns: [] } } as never);
    vi.mocked(updateSessionKeep).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names the speakers in the transcript and passes unknown ones through', () => {
    expect(formatSpeaker('AI')).toBe('AI Interviewer');
    expect(formatSpeaker('CANDIDATE')).toBe('Candidate');
    expect(formatSpeaker('SYSTEM')).toBe('SYSTEM');
  });

  it('sends the user to the dashboard when there is no session id', async () => {
    await renderAt('/results');
    expect(screen.getByText('Dashboard page')).toBeInTheDocument();
    expect(getSession).not.toHaveBeenCalled();
  });

  it('shows transcript and protection errors when the session request is refused', async () => {
    vi.mocked(getSession).mockResolvedValue({ success: false } as never);
    await renderAt('/interview/s1/feedback');
    expect(screen.getByText('Unable to load transcript. Please try again.')).toBeInTheDocument();
    expect(screen.getByText('Unable to load interview protection status.')).toBeInTheDocument();
  });

  it('shows an empty transcript when the session has no data', async () => {
    vi.mocked(getSession).mockResolvedValue({ success: true } as never);
    await renderAt('/interview/s1/feedback');
    expect(screen.getByText('No transcript turns recorded.')).toBeInTheDocument();
  });

  it('keeps the interview when the server confirms without echoing the flag', async () => {
    vi.mocked(updateSessionKeep).mockResolvedValue({ success: true } as never);
    await renderAt('/interview/s1/feedback');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Keep interview' }));
    });
    expect(updateSessionKeep).toHaveBeenCalledWith('s1', true);
    expect(screen.getByRole('button', { name: 'Unkeep interview' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows an error and leaves the interview unkept when the update is refused', async () => {
    vi.mocked(updateSessionKeep).mockResolvedValue({ success: false, message: 'Locked' } as never);
    await renderAt('/interview/s1/feedback');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Keep interview' }));
    });
    expect(screen.getByText("Couldn't update interview protection. Please try again.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep interview' })).toHaveAttribute('aria-pressed', 'false');
  });
});
