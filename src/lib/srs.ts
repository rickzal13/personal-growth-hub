import type { SrsRating, StudyProgress } from './types';

export interface SrsCalculationInput {
  interval_days?: number;
  ease_factor?: number;
  repetitions?: number;
}

export interface SrsCalculationResult {
  next_review_at: string;
  interval_days: number;
  ease_factor: number;
  repetitions: number;
  last_result: SrsRating;
}

const MIN_EASE_FACTOR = 1.3;
const DEFAULT_EASE_FACTOR = 2.5;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Lightweight SM-2 spaced repetition calculation tailored for daily 15-20 min sprints.
 */
export function calculateNextSrs(
  rating: SrsRating,
  current: SrsCalculationInput | null | undefined,
  now: Date = new Date()
): SrsCalculationResult {
  const prevInterval = Math.max(1, current?.interval_days ?? 1);
  const prevEase = Math.max(
    MIN_EASE_FACTOR,
    current?.ease_factor ?? DEFAULT_EASE_FACTOR
  );
  const prevReps = Math.max(0, current?.repetitions ?? 0);

  let intervalDays = prevInterval;
  let easeFactor = prevEase;
  let repetitions = prevReps;

  switch (rating) {
    case 'forgot':
    case 'requeue':
      repetitions = 0;
      intervalDays = 1;
      easeFactor = Math.max(
        MIN_EASE_FACTOR,
        Number((prevEase - 0.2).toFixed(2))
      );
      break;

    case 'hard':
      intervalDays = Math.max(1, Math.round(prevInterval * 1.2));
      easeFactor = Math.max(
        MIN_EASE_FACTOR,
        Number((prevEase - 0.15).toFixed(2))
      );
      repetitions = prevReps === 0 ? 1 : prevReps;
      break;

    case 'good':
      if (prevReps === 0) {
        intervalDays = 1;
      } else if (prevReps === 1) {
        intervalDays = 3;
      } else {
        intervalDays = Math.max(
          prevInterval + 1,
          Math.round(prevInterval * prevEase)
        );
      }
      repetitions = prevReps + 1;
      easeFactor = Number(prevEase.toFixed(2));
      break;

    case 'easy':
      if (prevReps === 0) {
        intervalDays = 4;
      } else {
        intervalDays = Math.max(
          prevInterval + 2,
          Math.round(prevInterval * prevEase * 1.3)
        );
      }
      repetitions = prevReps + 1;
      easeFactor = Number((prevEase + 0.15).toFixed(2));
      break;

    case 'mastered':
      intervalDays = Math.max(365, prevInterval);
      repetitions = prevReps + 1;
      easeFactor = Number(prevEase.toFixed(2));
      break;
  }

  const nextReviewDate = new Date(now.getTime() + intervalDays * MS_PER_DAY);

  return {
    next_review_at: nextReviewDate.toISOString(),
    interval_days: intervalDays,
    ease_factor: easeFactor,
    repetitions,
    last_result: rating,
  };
}

export function formatIntervalDays(intervalDays: number): string {
  if (intervalDays < 30) {
    return `${intervalDays}d`;
  }
  const months = Math.round(intervalDays / 30);
  if (months < 12) {
    return `${months}mo`;
  }
  const years = (intervalDays / 365).toFixed(1).replace(/\.0$/, '');
  return `${years}y`;
}

export function previewIntervalLabel(
  rating: SrsRating,
  current: Pick<
    StudyProgress,
    'interval_days' | 'ease_factor' | 'repetitions'
  > | null
): string {
  if (rating === 'forgot' || rating === 'requeue') return 'Re-queue';
  if (rating === 'mastered') return 'Done';
  const { interval_days } = calculateNextSrs(rating, current);
  return formatIntervalDays(interval_days);
}
