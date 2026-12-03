import { describe, expect, it } from 'vitest';
import { validateEmail } from './emailValidation';

describe('validateEmail length limits (coverage)', () => {
  it('rejects a username longer than 64 characters', () => {
    const result = validateEmail(`${'a'.repeat(65)}@example.com`);
    expect(result).toMatchObject({ isValid: false, error: 'Email username cannot exceed 64 characters.' });
  });

  it('rejects a domain longer than 255 characters', () => {
    const longDomain = `${Array.from({ length: 5 }, () => 'b'.repeat(60)).join('.')}.com`;
    const result = validateEmail(`user@${longDomain}`);
    expect(result).toMatchObject({ isValid: false, error: 'Email domain cannot exceed 255 characters.' });
  });
});
