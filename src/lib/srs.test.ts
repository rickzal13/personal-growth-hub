import { describe, expect, it } from 'vitest';
import {
  calculateNextSrs,
  formatIntervalDays,
  previewIntervalLabel,
} from './srs';

const FIXED_NOW = new Date('2026-12-24T03:00:00.000Z');

describe('calculateNextSrs', () => {
  it('resets repetitions and lowers ease factor on forgot', () => {
    const result = calculateNextSrs(
      'forgot',
      { interval_days: 10, ease_factor: 2.5, repetitions: 4 },
      FIXED_NOW
    );
    expect(result.repetitions).toBe(0);
    expect(result.interval_days).toBe(1);
    expect(result.ease_factor).toBe(2.3);
    expect(result.last_result).toBe('forgot');
    expect(result.next_review_at).toBe('2026-12-25T03:00:00.000Z');
  });

  it('never drops ease factor below 1.3', () => {
    const result = calculateNextSrs(
      'forgot',
      { interval_days: 1, ease_factor: 1.35, repetitions: 1 },
      FIXED_NOW
    );
    expect(result.ease_factor).toBe(1.3);
  });

  it('progresses good reviews 1d -> 3d -> scaled by ease factor', () => {
    const first = calculateNextSrs('good', null, FIXED_NOW);
    expect(first.interval_days).toBe(1);
    expect(first.repetitions).toBe(1);

    const second = calculateNextSrs('good', first, FIXED_NOW);
    expect(second.interval_days).toBe(3);
    expect(second.repetitions).toBe(2);

    const third = calculateNextSrs('good', second, FIXED_NOW);
    expect(third.interval_days).toBe(8);
    expect(third.repetitions).toBe(3);
  });

  it('boosts interval and ease factor on easy rating', () => {
    const first = calculateNextSrs('easy', null, FIXED_NOW);
    expect(first.interval_days).toBe(4);
    expect(first.ease_factor).toBe(2.65);

    const second = calculateNextSrs('easy', first, FIXED_NOW);
    expect(second.interval_days).toBeGreaterThan(first.interval_days);
    expect(second.ease_factor).toBe(2.8);
  });

  it('computes conservative growth on hard rating', () => {
    const result = calculateNextSrs(
      'hard',
      { interval_days: 5, ease_factor: 2.5, repetitions: 2 },
      FIXED_NOW
    );
    expect(result.interval_days).toBe(6);
    expect(result.ease_factor).toBe(2.35);
    expect(result.repetitions).toBe(2);
  });
});

describe('interval labels', () => {
  it('formats days, months, and years unambiguously in English', () => {
    expect(formatIntervalDays(1)).toBe('1d');
    expect(formatIntervalDays(3)).toBe('3d');
    expect(formatIntervalDays(30)).toBe('1mo');
    expect(formatIntervalDays(90)).toBe('3mo');
    expect(formatIntervalDays(365)).toBe('1y');
  });

  it('labels forgot and requeue as Re-queue and mastered as Done', () => {
    expect(previewIntervalLabel('forgot', null)).toBe('Re-queue');
    expect(previewIntervalLabel('requeue', null)).toBe('Re-queue');
    expect(previewIntervalLabel('mastered', null)).toBe('Done');
    expect(previewIntervalLabel('good', null)).toBe('1d');
    expect(previewIntervalLabel('easy', null)).toBe('4d');
  });

  it('handles requeue and mastered calculations', () => {
    const requeued = calculateNextSrs(
      'requeue',
      { interval_days: 5, ease_factor: 2.5, repetitions: 2 },
      FIXED_NOW
    );
    expect(requeued.repetitions).toBe(0);
    expect(requeued.interval_days).toBe(1);
    expect(requeued.last_result).toBe('requeue');

    const mastered = calculateNextSrs(
      'mastered',
      { interval_days: 3, ease_factor: 2.5, repetitions: 1 },
      FIXED_NOW
    );
    expect(mastered.interval_days).toBe(365);
    expect(mastered.repetitions).toBe(2);
    expect(mastered.last_result).toBe('mastered');
  });
});
