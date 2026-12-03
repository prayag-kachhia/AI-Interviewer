import { describe, it, expect } from 'vitest';
import { validateEmail } from './emailValidation';
import { checkPasswordStrength } from './passwordStrength';

describe('TS-6 — Black-Box Client Validation Boundaries (Sign-Up Email & Password)', () => {
  describe('Sign-Up Email Boundary Values & Equivalence Classes', () => {
    it('BB-EML-01: rejects empty and whitespace-only strings (min - 1)', () => {
      expect(validateEmail('').isValid).toBe(false);
      expect(validateEmail('   ').isValid).toBe(false);
    });

    it('BB-EML-02 & BB-EML-03: accepts shortest valid 2-char TLD (min) and rejects 1-char TLD', () => {
      expect(validateEmail('a@b.cd').isValid).toBe(true);
      expect(validateEmail('a@b.c').isValid).toBe(false);
    });

    it('BB-EML-04 & BB-EML-05: enforces 64-char local-part maximum (64 pass, 65 fail)', () => {
      expect(validateEmail(`${'a'.repeat(64)}@example.com`).isValid).toBe(true);
      expect(validateEmail(`${'a'.repeat(65)}@example.com`).isValid).toBe(false);
    });

    it('BB-EML-06 & BB-EML-07: enforces 255-char domain maximum (255 pass, 256 fail)', () => {
      const label60 = 'a'.repeat(60);
      // 60 + 1 + 60 + 1 + 60 + 1 + 60 + 1 + 11 = 255 chars
      const domain255 = `${label60}.${label60}.${label60}.${label60}.${'b'.repeat(7)}.com`;
      expect(domain255.length).toBe(255);
      expect(validateEmail(`u@${domain255}`).isValid).toBe(true);

      const domain256 = `${label60}.${label60}.${label60}.${label60}.${'b'.repeat(8)}.com`;
      expect(domain256.length).toBe(256);
      expect(validateEmail(`u@${domain256}`).isValid).toBe(false);
    });
  });

  describe('Sign-Up Password Boundary Values & Equivalence Classes', () => {
    it('BB-PWD-01 & BB-PWD-02: rejects 7 chars (min - 1) and accepts 8-char strong password (min)', () => {
      const belowMin = checkPasswordStrength('Xk9#mP2', 'candidate@example.com');
      expect(belowMin.strength).toBe('weak');

      const exactMin = checkPasswordStrength('Xk9#mP2q', 'candidate@example.com');
      expect(exactMin.strength).toBe('strong');
      expect(exactMin.score).toBe(7);
    });

    it('BB-PWD-03: accepts long 128-char strong password', () => {
      const longStrong = `Xk9#${'mP2q'.repeat(31)}`;
      expect(longStrong.length).toBe(128);
      const res = checkPasswordStrength(longStrong, 'candidate@example.com');
      expect(res.strength).toBe('strong');
    });

    it('BB-PWD-04: rejects common passwords and passwords containing email username tokens', () => {
      expect(checkPasswordStrength('Password123!', 'other@example.com').strength).not.toBe('strong');
      expect(checkPasswordStrength('Prakriti99!', 'prakriti@example.com').strength).not.toBe('strong');
    });
  });
});
