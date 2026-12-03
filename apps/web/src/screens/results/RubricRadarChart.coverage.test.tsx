import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { RadarAngleTick } from './RubricRadarChart';

describe('RadarAngleTick (coverage)', () => {
  it('starts a new line before chunking a very long word that follows a short one', () => {
    const { container } = render(
      <svg width={320} height={290}>
        <RadarAngleTick x={160} y={80} cx={160} cy={160} textAnchor="middle" verticalAnchor="end"
          payload={{ value: 'Data Supercalifragilisticexpialidociousnessxyzabcdefghijklmnop' }} />
      </svg>,
    );
    const lines = Array.from(container.querySelectorAll('tspan')).map((t) => t.textContent);
    expect(lines[0]).toBe('Data');
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.slice(1).join('')).toBe('Supercalifragilisticexpialidociousnessxyzabcdefghijklmnop');
  });
});
