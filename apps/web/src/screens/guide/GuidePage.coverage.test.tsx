import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { GuidePage } from './GuidePage';
import { getInsights, updateRoadmapProgress } from '../../lib/api';
import type { ImprovementPlan } from '../../types';

vi.mock('../../lib/api', () => ({
  getInsights: vi.fn(),
  updateRoadmapProgress: vi.fn(),
}));

const RESOURCE = {
  id: 'dsa-graphs',
  topic: 'DSA',
  title: 'Graph traversal primer',
  url: 'https://example.com/graphs',
  description: 'BFS and DFS with examples.',
  type: 'guide',
};

function strongPlan(): ImprovementPlan {
  return {
    id: 'plan-1',
    userId: 'user-1',
    topics: [{ topic: 'DSA', score: 5, summary: 'Strong on data structures.' }],
    plan: [
      {
        id: 'plan-dsa',
        topic: 'DSA',
        score: 5,
        summary: 'Strong on data structures.',
        action: 'Keep practising graphs',
        resourceId: 'dsa-graphs',
        actions: [
          { id: 'act-1', action: 'Read the graph primer', resourceId: 'dsa-graphs', completed: false, resource: RESOURCE },
          { id: 'act-2', action: 'Solve two graph problems', resourceId: 'dsa-graphs', completed: false, resource: RESOURCE },
        ],
      },
    ],
    resources: [],
  } as unknown as ImprovementPlan;
}

async function renderGuide() {
  render(
    <MemoryRouter>
      <GuidePage />
    </MemoryRouter>,
  );
  await act(async () => {});
}

describe('GuidePage (coverage)', () => {
  beforeEach(() => {
    vi.mocked(getInsights).mockReset();
    vi.mocked(updateRoadmapProgress).mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('treats a plan with no topics and no actions as no guide yet', async () => {
    vi.mocked(getInsights).mockResolvedValue({ topics: [], plan: [] } as never);
    await renderGuide();
    expect(screen.getByText('No Improvement Guide Yet')).toBeInTheDocument();
  });

  it('reloads the page when Retry is pressed after a load error', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    vi.mocked(getInsights).mockRejectedValue(new Error('Insights service down'));
    await renderGuide();
    expect(screen.getByText('Insights service down')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('shows every topic when none is weak and lists roadmap resources once', async () => {
    vi.mocked(getInsights).mockResolvedValue(strongPlan() as never);
    await renderGuide();
    expect(screen.getByText('Strong on data structures.')).toBeInTheDocument();

    const resources = document.querySelector('section[aria-labelledby="resources-heading"]') as HTMLElement;
    expect(within(resources).getAllByText('Graph traversal primer')).toHaveLength(1);
  });

  it('keeps the local tick when the server reply does not mention the action', async () => {
    vi.mocked(getInsights).mockResolvedValue(strongPlan() as never);
    vi.mocked(updateRoadmapProgress).mockResolvedValue({
      plan: [
        { topic: 'DSA', actions: [{ id: 'act-2', completed: false }] },
        { topic: 'OS', actions: [] },
      ],
    } as never);
    await renderGuide();

    const box = screen.getByRole('checkbox', { name: 'Mark Read the graph primer as completed' });
    await act(async () => {
      fireEvent.click(box);
    });
    expect(updateRoadmapProgress).toHaveBeenCalledWith('act-1', true);
    expect(box).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Mark Solve two graph problems as completed' })).not.toBeChecked();
  });
});
