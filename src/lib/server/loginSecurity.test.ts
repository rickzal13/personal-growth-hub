import { describe, expect, it } from 'vitest';
import {
  evaluateLockout,
  extractClientIp,
  hashAttemptKey,
} from './loginSecurity';

describe('admin login security helpers', () => {
  it('hashes ip and username keys deterministically without raw PII', () => {
    const key1 = hashAttemptKey('user', 'Erick.Rizal');
    const key2 = hashAttemptKey('user', 'erick.rizal');
    expect(key1).toBe(key2);
    expect(key1.startsWith('user:')).toBe(true);
    expect(key1).not.toContain('erick.rizal');
  });

  it('extracts first IP from x-forwarded-for', () => {
    const req = new Request('http://localhost:3000/api/auth/login', {
      headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
    });
    expect(extractClientIp(req)).toBe('203.0.113.10');
  });

  it('computes lockout status and remaining seconds', () => {
    const now = new Date('2026-12-24T04:00:00.000Z').getTime();
    expect(evaluateLockout([{ locked_until: null }], now)).toEqual({
      locked: false,
      retryAfterSeconds: 0,
    });

    expect(
      evaluateLockout(
        [{ locked_until: '2026-12-24T03:59:59.000Z' }],
        now
      )
    ).toEqual({ locked: false, retryAfterSeconds: 0 });

    const locked = evaluateLockout(
      [{ locked_until: '2026-12-24T04:02:00.000Z' }],
      now
    );
    expect(locked).toEqual({ locked: true, retryAfterSeconds: 120 });
  });
});
