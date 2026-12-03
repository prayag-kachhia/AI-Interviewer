import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TypedAnswerBox } from './TypedAnswerBox';

describe('TypedAnswerBox (coverage)', () => {
  it('passes typed text up to the parent', () => {
    const onChange = vi.fn();
    render(
      <TypedAnswerBox
        show
        onToggleShow={vi.fn()}
        value=""
        onChange={onChange}
        onSubmit={vi.fn()}
        disabled={false}
        savingTurn={false}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText(/speak via accessibility fallback/i), {
      target: { value: 'I would use a queue.' },
    });
    expect(onChange).toHaveBeenCalledWith('I would use a queue.');
  });
});
