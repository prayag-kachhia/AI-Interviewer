import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';

vi.mock('./App.tsx', () => ({ default: () => <h1>App shell</h1> }));

describe('main entry point (coverage)', () => {
  afterEach(() => {
    document.getElementById('root')?.remove();
  });

  it('mounts the app into the #root element', async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.appendChild(root);

    await act(async () => {
      await import('./main');
    });

    expect(root).toContainElement(screen.getByRole('heading', { name: 'App shell' }));
  });
});
