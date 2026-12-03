import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { NotFound } from './NotFound';

let mockUser: { id: string; email: string; name: string } | null = null;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

afterEach(() => {
  mockUser = null;
});

describe('NotFound screen', () => {
  it('renders 404 heading and link back to home for signed-out visitors', () => {
    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { level: 1, name: /404 — Page Not Found/i })
    ).toBeInTheDocument();
    const homeLink = screen.getByRole('link', { name: /back to home/i });
    expect(homeLink).toHaveAttribute('href', '/');
    expect(
      screen.queryByRole('link', { name: /go to dashboard/i })
    ).not.toBeInTheDocument();
  });

  it('offers links to dashboard and home when signed in', () => {
    mockUser = { id: 'u1', email: 'user@example.com', name: 'Test User' };

    render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('link', { name: /go to dashboard/i })
    ).toHaveAttribute('href', '/dashboard');
    expect(
      screen.getByRole('link', { name: /back to home/i })
    ).toHaveAttribute('href', '/');
  });

  it('has no accessibility violations', async () => {
    const { container } = render(
      <MemoryRouter>
        <NotFound />
      </MemoryRouter>
    );

    expect(await axe(container)).toHaveNoViolations();
  });
});
