import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './ThemeContext';

function Probe() {
  const { theme, setTheme, toggleTheme } = useTheme();
  return (
    <div>
      <button onClick={toggleTheme}>{theme}</button>
      <button onClick={() => setTheme('graphite')}>Set Graphite</button>
    </div>
  );
}

const root = document.documentElement;
const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
const originalMatchMediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');

describe('ThemeProvider', () => {
  beforeEach(() => {
    localStorage.clear();
    root.className = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalLocalStorageDescriptor) {
      Object.defineProperty(window, 'localStorage', originalLocalStorageDescriptor);
    }
    if (originalMatchMediaDescriptor) {
      Object.defineProperty(window, 'matchMedia', originalMatchMediaDescriptor);
    } else {
      delete (window as { matchMedia?: unknown }).matchMedia;
    }
  });

  it('cycles Swiss, Haute, Graphite and back', () => {
    localStorage.setItem('theme', 'light');
    render(<ThemeProvider><Probe /></ThemeProvider>);
    const button = screen.getAllByRole('button')[0];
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

    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(root).not.toHaveClass('dark');
    expect(root).not.toHaveClass('graphite');
    expect(localStorage.getItem('theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: 'Set Graphite' }));
    expect(root).toHaveClass('dark', 'graphite');
    expect(localStorage.getItem('theme')).toBe('graphite');
  });

  it('ignores a saved value it does not know', () => {
    localStorage.setItem('theme', 'sepia');
    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(['light', 'dark']).toContain(screen.getAllByRole('button')[0].textContent);
  });

  it('provides safe defaults when useTheme is called outside ThemeProvider', () => {
    render(<Probe />);
    const toggleBtn = screen.getByRole('button', { name: 'dark' });
    fireEvent.click(toggleBtn);
    fireEvent.click(screen.getByRole('button', { name: 'Set Graphite' }));
    expect(toggleBtn).toHaveTextContent('dark');
  });

  it('falls back to system preference when localStorage.getItem throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage access denied', 'SecurityError');
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn((query: string) => ({
        matches: query === '(prefers-color-scheme: light)',
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    render(<ThemeProvider><Probe /></ThemeProvider>);
    expect(screen.getAllByRole('button')[0]).toHaveTextContent('light');
    expect(root).not.toHaveClass('dark');
  });

  it('continues rendering and switching themes when localStorage.setItem throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    render(<ThemeProvider><Probe /></ThemeProvider>);
    const toggleBtn = screen.getAllByRole('button')[0];
    expect(toggleBtn).toHaveTextContent('dark');
    expect(root).toHaveClass('dark');

    fireEvent.click(screen.getByRole('button', { name: 'Set Graphite' }));
    expect(toggleBtn).toHaveTextContent('graphite');
    expect(root).toHaveClass('dark', 'graphite');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveTextContent('light');
    expect(root).not.toHaveClass('dark');
  });

  it('continues rendering and switching themes when window.localStorage getter throws', () => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Storage disabled', 'SecurityError');
      },
    });

    render(<ThemeProvider><Probe /></ThemeProvider>);
    const toggleBtn = screen.getAllByRole('button')[0];
    expect(toggleBtn).toHaveTextContent('dark');

    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveTextContent('graphite');
    expect(root).toHaveClass('dark', 'graphite');
  });
});
