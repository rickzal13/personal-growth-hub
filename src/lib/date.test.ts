import { describe, expect, it } from 'vitest';
import { addDaysToDateKey, calculateStreak, getLocalDateKey } from './date';

describe('getLocalDateKey (WIB / Asia/Jakarta)', () => {
  it('keeps 00:30 WIB on the new local calendar day instead of UTC yesterday', () => {
    // 2026-12-23T17:30:00Z === 2026-12-24 00:30 WIB
    const earlyMorningWib = new Date('2026-12-23T17:30:00.000Z');
    expect(getLocalDateKey(earlyMorningWib)).toBe('2026-12-24');
  });

  it('shifts date keys cleanly across month boundaries', () => {
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToDateKey('2026-01-01', -1)).toBe('2025-12-31');
  });
});

describe('calculateStreak', () => {
  it('counts consecutive active days ending today', () => {
    const streak = calculateStreak(
      [
        { log_date: '2026-12-24', srs_done: 1, quiz_done: 0, reading_done: 0 },
        { log_date: '2026-12-23', srs_done: 5, quiz_done: 1, reading_done: 1 },
        { log_date: '2026-12-22', srs_done: 0, quiz_done: 1, reading_done: 0 },
        { log_date: '2026-12-20', srs_done: 5, quiz_done: 1, reading_done: 1 },
      ],
      '2026-12-24'
    );
    expect(streak).toBe(3);
  });

  it('stays relaxed when today is not started yet if yesterday was active', () => {
    const streak = calculateStreak(
      [
        { log_date: '2026-12-23', srs_done: 3, quiz_done: 0, reading_done: 0 },
        { log_date: '2026-12-22', srs_done: 0, quiz_done: 0, reading_done: 1 },
      ],
      '2026-12-24'
    );
    expect(streak).toBe(2);
  });

  it('returns 0 when neither today nor yesterday has activity', () => {
    const streak = calculateStreak(
      [{ log_date: '2026-12-22', srs_done: 5, quiz_done: 1, reading_done: 1 }],
      '2026-12-24'
    );
    expect(streak).toBe(0);
  });
});
