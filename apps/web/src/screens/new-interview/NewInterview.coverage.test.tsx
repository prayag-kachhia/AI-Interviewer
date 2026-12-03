import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLES } from '@interview/contracts';
import { NewInterview } from './NewInterview';
import * as api from '../../lib/api';

vi.mock('../../lib/api', () => ({
  createSession: vi.fn(),
  getRoles: vi.fn(),
  getLatestResume: vi.fn(),
}));

describe('NewInterview (coverage)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.getRoles).mockResolvedValue({ success: true, data: ROLES } as never);
    vi.mocked(api.getLatestResume).mockResolvedValue({ success: false } as never);
  });

  it('shows a default error and stays on the page when the server will not start the interview', async () => {
    vi.mocked(api.createSession).mockResolvedValue({ success: false } as never);
    render(
      <MemoryRouter initialEntries={['/new-interview']}>
        <Routes>
          <Route path="/new-interview" element={<NewInterview />} />
          <Route path="/interview/:id" element={<p>Interview room</p>} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Software Engineer' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /start interview/i }));
    });
    expect(screen.getByText('The interview could not start. Try again.')).toBeInTheDocument();
    expect(screen.queryByText('Interview room')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start interview/i })).toBeEnabled();
  });

  it('keeps the built-in roles when the role list cannot be fetched', async () => {
    vi.mocked(api.getRoles).mockRejectedValue(new Error('offline'));
    render(
      <MemoryRouter initialEntries={['/new-interview']}>
        <NewInterview />
      </MemoryRouter>,
    );
    await act(async () => {});
    for (const role of ROLES) {
      expect(screen.getByRole('radio', { name: role.label })).toBeInTheDocument();
    }
  });
});
