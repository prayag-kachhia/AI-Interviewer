import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './ThemeContext';

function Probe() {
  const { theme, setTheme, toggleTheme } = useTheme();
  return (
    <div>
      <button onClick={toggleTheme}>{theme}</button>
      <button onClick={() => setTheme('graphite')}>set-graphite</button>
    </div>
  );
}

const root = document.documentElement;

describe('ThemeProvider', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    localStorage.clear();
    root.className = '';
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('cycles Swiss, Haute, Graphite and back', () => {
    localStorage.setItem('theme', 'light');
    render(<ThemeProvider><Probe /></ThemeProvider>);
    const button = screen.getByRole('button', { name: 'light' });
    expect(button).toHaveTextContent('light');
    fireEvent.click(button);
    expect(button).toHaveTextContent('dark');
    fireEvent.click(button);
    expect(button).toHaveTextContent('graphite');
    fireEvent.click(button);
    expect(button).toHaveTextContent('light');
  });

  it('puts the right classes on <html> for each theme', () => {
    localStorage.setItem('theme', 'graphite');
    render(<ThemeProvider><Probe /></ThemeProvider>);
    // Graphite is a dark theme that overrides Haute.
    expect(root).toHaveClass('dark', 'graphite');

    fireEvent.click(screen.getByRole('button', { name: 'graphite' }));
    expect(root).not.toHaveClass('dark');
    expect(root).not.toHaveClass('graphite');
    expect(localStorage.getItem('theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: 'set-graphite' }));
    expect(root).toHaveClass('dark', 'graphite');
    expect(localStorage.getItem('theme')).toBe('graphite');
  });

  it('ignores a saved value it does not know and respects prefers-color-scheme: light', () => {
    localStorage.setItem('theme', 'sepia');
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getByRole('button', { name: 'light' })).toHaveTextContent('light');
  });

  it('provides safe defaults when useTheme is called outside ThemeProvider', () => {
    render(<Probe />);
    const toggleBtn = screen.getByRole('button', { name: 'dark' });
    fireEvent.click(toggleBtn);
    fireEvent.click(screen.getByRole('button', { name: 'set-graphite' }));
    expect(toggleBtn).toHaveTextContent('dark');
  });
});
