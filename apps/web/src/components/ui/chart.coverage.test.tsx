import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ChartContainer, ChartLegendContent, ChartTooltipContent, type ChartConfig } from './chart';

const Star = () => <svg data-testid="star-icon" />;

const config: ChartConfig = {
  score: { label: 'Score', color: '#111111' },
  pace: { label: 'Pace', theme: { light: '#222222', dark: '#333333' } },
  chrome: { label: 'Chrome browser', icon: Star },
  safari: { label: 'Safari browser' },
  plain: {},
};

function inChart(node: React.ReactNode, chartConfig: ChartConfig = config) {
  return render(
    <ChartContainer config={chartConfig} id="cov">
      {node as React.ReactElement}
    </ChartContainer>,
  );
}

describe('ChartContainer (coverage)', () => {
  it('writes a CSS colour variable per configured series for light and dark themes', () => {
    const { container } = inChart(<div />);
    const css = container.querySelector('style')?.innerHTML ?? '';
    expect(css).toContain('[data-chart=chart-cov]');
    expect(css).toContain('.dark [data-chart=chart-cov]');
    expect(css).toContain('--color-score: #111111;');
    expect(css).toContain('--color-pace: #222222;');
    expect(css).toContain('--color-pace: #333333;');
    expect(css).not.toContain('--color-plain');
  });

  it('skips a theme colour that is missing for one theme', () => {
    const partial = { half: { theme: { light: '#444444' } } } as unknown as ChartConfig;
    const { container } = inChart(<div />, partial);
    const css = container.querySelector('style')?.innerHTML ?? '';
    expect(css.match(/--color-half/g)).toHaveLength(1);
  });

  it('installs a no-op ResizeObserver where the browser has none', () => {
    const observer = new window.ResizeObserver(() => {});
    expect(() => {
      observer.observe(document.body);
      observer.unobserve(document.body);
      observer.disconnect();
    }).not.toThrow();
  });
});

describe('ChartTooltipContent (coverage)', () => {
  it('must be used inside a ChartContainer', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<ChartTooltipContent active payload={[]} />)).toThrow(
      'useChart must be used within a <ChartContainer />',
    );
    spy.mockRestore();
  });

  it('renders nothing when inactive or without data', () => {
    inChart(<ChartTooltipContent active={false} payload={[{ name: 'score', value: 1 }] as never} />);
    expect(screen.queryByText('Score')).not.toBeInTheDocument();
    inChart(<ChartTooltipContent active payload={[]} />);
    expect(screen.queryByText('Score')).not.toBeInTheDocument();
  });

  it('shows the configured label, series names and formatted values', () => {
    inChart(
      <ChartTooltipContent
        active
        label="score"
        payload={
          [
            { name: 'score', dataKey: 'score', value: 1200, color: '#f00' },
            { name: 'chrome', value: 'fast', payload: { fill: '#0f0' } },
            { name: 'unconfigured', value: undefined },
          ] as never
        }
      />,
    );
    // The tooltip heading comes from the config label for "score".
    expect(screen.getAllByText('Score')).toHaveLength(2);
    expect(screen.getByText('1,200')).toBeInTheDocument();
    expect(screen.getByText('fast')).toBeInTheDocument();
    expect(screen.getByTestId('star-icon')).toBeInTheDocument();
    expect(screen.getByText('unconfigured')).toBeInTheDocument();
  });

  it('uses a raw string label that is not in the config, and hides the label on request', () => {
    const { unmount } = inChart(
      <ChartTooltipContent active label="Week 3" payload={[{ name: 'score', value: 7 }] as never} />,
    );
    expect(screen.getByText('Week 3')).toBeInTheDocument();
    unmount();

    inChart(<ChartTooltipContent active hideLabel label="Week 3" payload={[{ name: 'score', value: 7 }] as never} />);
    expect(screen.queryByText('Week 3')).not.toBeInTheDocument();
  });

  it('formats the label and values with custom formatters', () => {
    inChart(
      <ChartTooltipContent
        active
        label="score"
        labelFormatter={(value) => <span>Label: {String(value)}</span>}
        formatter={(value, name) => <span>{`${name} = ${value}`}</span>}
        payload={[{ name: 'score', value: 9 }] as never}
      />,
    );
    expect(screen.getByText('Label: Score')).toBeInTheDocument();
    expect(screen.getByText('score = 9')).toBeInTheDocument();
  });

  it('nests the label beside a single line or dashed indicator', () => {
    const { container, unmount } = inChart(
      <ChartTooltipContent active indicator="line" labelKey="score" payload={[{ name: 'score', value: 3 }] as never} />,
    );
    expect(screen.getAllByText('Score').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelector('.w-1')).not.toBeNull();
    unmount();

    const dashed = inChart(
      <ChartTooltipContent active indicator="dashed" color="#abc" payload={[{ name: 'pace', value: 4 }] as never} />,
    );
    expect(dashed.container.querySelector('.border-dashed')).not.toBeNull();
    // With one series the heading is nested next to the series name, so both read "Pace".
    expect(screen.getAllByText('Pace')).toHaveLength(2);
  });

  it('can hide the colour indicator and omit an unknown label', () => {
    const { container } = inChart(
      <ChartTooltipContent active hideIndicator payload={[{ dataKey: 'mystery', value: 5 }] as never} />,
    );
    expect(container.querySelector('.h-2\\.5.w-2\\.5')).toBeNull();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('looks up series names through nameKey on the item or its payload', () => {
    inChart(
      <ChartTooltipContent
        active
        hideLabel
        nameKey="browser"
        payload={
          [
            { name: 'a', value: 1, browser: 'chrome' },
            { name: 'b', value: 2, payload: { browser: 'safari' } },
          ] as never
        }
      />,
    );
    expect(screen.getByTestId('star-icon')).toBeInTheDocument();
    expect(screen.getByText('Safari browser')).toBeInTheDocument();
  });
});

describe('ChartLegendContent (coverage)', () => {
  it('renders nothing without legend items', () => {
    const { container } = inChart(<ChartLegendContent payload={[]} />);
    expect(container.querySelector('.pt-3')).toBeNull();
  });

  it('shows configured labels with icons or colour swatches', () => {
    const { container, unmount } = inChart(
      <ChartLegendContent
        verticalAlign="top"
        payload={
          [
            { value: 'chrome', dataKey: 'chrome', color: '#0f0' },
            { value: 'score', dataKey: 'score', color: '#f00' },
          ] as never
        }
      />,
    );
    expect(container.querySelector('.pb-3')).not.toBeNull();
    expect(screen.getByTestId('star-icon')).toBeInTheDocument();
    expect(screen.getByText('Chrome browser')).toBeInTheDocument();
    expect(screen.getByText('Score')).toBeInTheDocument();
    unmount();

    const hidden = inChart(
      <ChartLegendContent hideIcon nameKey="browser" payload={[{ value: 'x', browser: 'chrome', color: '#0f0' }] as never} />,
    );
    expect(screen.queryByTestId('star-icon')).not.toBeInTheDocument();
    expect(hidden.container.querySelector('.pt-3')).not.toBeNull();
    expect(screen.getByText('Chrome browser')).toBeInTheDocument();
  });

  it('falls back to the "value" key when an item has no data key', () => {
    inChart(<ChartLegendContent payload={[{ value: 'only', color: '#000' }] as never} />, {
      value: { label: 'Default series' },
    });
    expect(screen.getByText('Default series')).toBeInTheDocument();
  });
});
