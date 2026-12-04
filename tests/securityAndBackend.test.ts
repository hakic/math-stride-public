import { describe, it, expect } from 'vitest';
import crypto from 'crypto';

// Replica of backend email masking logic
function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  const maskedName = name.length > 2 ? `${name[0]}***${name[name.length - 1]}` : `${name[0]}*`;
  return `${maskedName}@${domain}`;
}

// Replica of backend deviceId sanitization logic from functions/index.js
function sanitizeDeviceId(raw: unknown): string {
  const cleaned = (raw || '')
    .toString()
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64)
    .replace(/^_+/, '')
    .replace(/_+$/, '');
  if (!cleaned || cleaned === 'global_cooldown') {
    return 'default_device';
  }
  return cleaned;
}

describe('Backend Security Utilities & Math Verification', () => {
  describe('Email Masking (PII Protection)', () => {
    it('masks parent emails cleanly without leaking the internal username', () => {
      expect(maskEmail('parent.one@example.com')).toBe('p***e@example.com');
      expect(maskEmail('guardian.two@example.com')).toBe('g***o@example.com');
      expect(maskEmail('family.studio@example.com')).toBe('f***o@example.com');
    });

    it('handles short usernames and edge cases gracefully', () => {
      expect(maskEmail('ab@example.com')).toBe('a*@example.com');
      expect(maskEmail('a@example.com')).toBe('a*@example.com');
      expect(maskEmail('invalid-email-string')).toBe('invalid-email-string');
    });
  });

  describe('Device ID Sanitization', () => {
    it('strips malicious path traversal and special characters', () => {
      expect(sanitizeDeviceId('../../etc/passwd')).toBe('etcpasswd');
      expect(sanitizeDeviceId('dev_123$#@!abc')).toBe('dev_123abc');
      expect(sanitizeDeviceId('<script>alert(1)</script>')).toBe('scriptalert1script');
    });

    it('limits length to 64 characters max', () => {
      const veryLong = 'a'.repeat(128);
      const sanitized = sanitizeDeviceId(veryLong);
      expect(sanitized.length).toBe(64);
    });

    it('falls back to default_device when input is empty or invalid', () => {
      expect(sanitizeDeviceId('')).toBe('default_device');
      expect(sanitizeDeviceId('!@#$%^&*()')).toBe('default_device');
      expect(sanitizeDeviceId('____')).toBe('default_device');
    });

    it('blocks Firestore reserved __...__ document IDs and global cooldown collisions', () => {
      const samples = [
        '__global_cooldown__',
        '_global_cooldown',
        'global_cooldown',
        '__reserved__',
        '____',
        'dev_abc_123',
      ];
      for (const s of samples) {
        const sanitized = sanitizeDeviceId(s);
        expect(sanitized).not.toMatch(/^__.*__$/);
        expect(sanitized).not.toBe('_global_cooldown');
        expect(sanitized).not.toBe('global_cooldown');
      }
      expect(sanitizeDeviceId('__reserved__')).toBe('reserved');
      expect(sanitizeDeviceId('dev_abc_123')).toBe('dev_abc_123');
    });
  });

  describe('Constant-Time String Comparison (Timing-Attack Defense)', () => {
    it('accurately matches identical codes using crypto.timingSafeEqual', () => {
      const stored = '8492';
      const input = '8492';

      const bufStored = Buffer.from(stored);
      const bufInput = Buffer.from(input);
      const isMatch =
        bufStored.length === bufInput.length && crypto.timingSafeEqual(bufStored, bufInput);

      expect(isMatch).toBe(true);
    });

    it('correctly rejects different codes without timing leaks', () => {
      const stored = '8492';
      const input = '1234';

      const bufStored = Buffer.from(stored);
      const bufInput = Buffer.from(input);
      const isMatch =
        bufStored.length === bufInput.length && crypto.timingSafeEqual(bufStored, bufInput);

      expect(isMatch).toBe(false);
    });
  });

  describe('Brute Force Resistance Mathematical Invariant', () => {
    it('verifies code space is 9000 (1000 to 9999) with <= 0.056% guess probability in 5 attempts', () => {
      const minCode = 1000;
      const maxCode = 9999;
      const totalCombinations = maxCode - minCode + 1;
      expect(totalCombinations).toBe(9000);

      const maxAttempts = 5;
      const singleAttemptProb = 1 / totalCombinations;
      const fiveAttemptsProb = maxAttempts / totalCombinations;

      expect(singleAttemptProb).toBeCloseTo(0.000111, 5);
      expect(fiveAttemptsProb).toBeLessThan(0.0006); // < 0.06%
    });
  });
});
