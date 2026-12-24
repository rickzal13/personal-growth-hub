import type { DailyLog } from './types';

export const APP_TIMEZONE = 'Asia/Jakarta';

/**
 * Returns local calendar date key (YYYY-MM-DD) in Asia/Jakarta timezone
 * so late-night sessions (00:00-06:59 WIB) are not shifted to UTC yesterday.
 */
export function getLocalDateKey(
  date: Date = new Date(),
  timeZone: string = APP_TIMEZONE
): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Shifts a YYYY-MM-DD calendar date key by deltaDays without DST skew. */
export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return utcDate.toISOString().slice(0, 10);
}

/** Counts a relaxed daily streak: active if today or yesterday has any logged progress. */
export function calculateStreak(
  logs: Pick<DailyLog, 'log_date' | 'srs_done' | 'quiz_done' | 'reading_done'>[],
  todayKey: string = getLocalDateKey()
): number {
  const activeDates = new Set(
    logs
      .filter((log) => log.srs_done > 0 || log.quiz_done > 0 || log.reading_done > 0)
      .map((log) => log.log_date.slice(0, 10))
  );

  let cursor = activeDates.has(todayKey)
    ? todayKey
    : addDaysToDateKey(todayKey, -1);

  if (!activeDates.has(cursor)) {
    return 0;
  }

  let streak = 0;
  while (activeDates.has(cursor)) {
    streak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return streak;
}

export function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: APP_TIMEZONE,
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
