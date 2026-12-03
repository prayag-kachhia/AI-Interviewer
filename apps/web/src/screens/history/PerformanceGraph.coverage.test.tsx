import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { PerformanceGraph, type PerformancePoint } from './PerformanceGraph';

const POINTS: PerformancePoint[] = [
  { sessionId: 's-1', score: 3.2, displayDate: 'Nov 1', fullDate: 'November 1, 2026', roleLabel: 'Backend Engineer', index: 0 },
  { sessionId: 's-2', score: 4.4, displayDate: 'Nov 8', fullDate: 'November 8, 2026', roleLabel: 'Frontend Engineer', index: 1 },
];

async function renderAndHoverLatest() {
  const onSelectSession = vi.fn();
  const view = render(
    <MemoryRouter>
      <PerformanceGraph chartData={POINTS} onSelectSession={onSelectSession} />
    </MemoryRouter>,
  );
  const chart = view.container.querySelector('.recharts-wrapper') as HTMLElement;
  // The test chart is 400px wide, so the right-hand side is nearest the latest interview.
  // Recharts may ignore a hover before its first layout, so hover again until the tooltip shows.
  await waitFor(() => {
    fireEvent.mouseMove(chart, { clientX: 300, clientY: 100 });
    expect(view.container.querySelector('.recharts-active-dot circle')).not.toBeNull();
    expect(view.container.querySelector('.recharts-tooltip-wrapper')).toHaveTextContent('Frontend Engineer');
  });
  return { ...view, onSelectSession };
}

describe('PerformanceGraph (coverage)', () => {
  it('shows the role, date and score of the hovered interview in the tooltip', async () => {
    const { container } = await renderAndHoverLatest();
    const tooltip = container.querySelector('.recharts-tooltip-wrapper');
    expect(tooltip).toHaveTextContent('Frontend Engineer');
    expect(tooltip).toHaveTextContent('November 8, 2026');
    expect(tooltip).toHaveTextContent('4.4/ 5.0');
    expect(tooltip).toHaveTextContent('Click point to view feedback');
  });

  it('opens the hovered interview when its highlighted point is clicked', async () => {
    const { container, onSelectSession } = await renderAndHoverLatest();
    const activeDot = container.querySelector('.recharts-active-dot circle') as Element;
    expect(activeDot).not.toBeNull();
    await act(async () => {
      fireEvent.click(activeDot);
    });
    expect(onSelectSession).toHaveBeenCalledWith('s-2');
  });
});
