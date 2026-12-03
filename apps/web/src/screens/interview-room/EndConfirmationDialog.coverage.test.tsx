import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { END_REASONS } from '@interview/contracts';
import { EndConfirmationDialog } from './EndConfirmationDialog';

// The dialog borrows formatClock from useInterview, which imports the API client.
vi.mock('../../lib/api', () => ({
  getSession: vi.fn(),
  postTurn: vi.fn(),
  postNextQuestion: vi.fn(),
  endSession: vi.fn(),
}));

describe('EndConfirmationDialog (coverage)', () => {
  it('sends no reason when the user changes their mind to "prefer not to say"', () => {
    const onConfirm = vi.fn();
    render(<EndConfirmationDialog isOpen onClose={vi.fn()} onConfirm={onConfirm} remainingSeconds={300} />);

    fireEvent.click(screen.getByRole('radio', { name: END_REASONS[0].label }));
    expect(screen.getByRole('radio', { name: END_REASONS[0].label })).toBeChecked();

    fireEvent.click(screen.getByRole('radio', { name: /prefer not to say/i }));
    expect(screen.getByRole('radio', { name: /prefer not to say/i })).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /yes, end interview/i }));
    expect(onConfirm).toHaveBeenCalledWith(undefined);
  });
});
