import type { Sql } from 'postgres';
import { DAILY_TARGETS, type DailyLog } from '@/lib/types';

export type DailyLogField = 'srs_done' | 'quiz_done' | 'reading_done';

export interface RawDailyLogRow {
  id: string;
  log_date: string;
  srs_done: number;
  quiz_done: number;
  reading_done: number;
  completed_at: string | null;
}

export function normalizeDailyLogRow(row: RawDailyLogRow): DailyLog {
  return {
    id: String(row.id),
    log_date: String(row.log_date).slice(0, 10),
    srs_done: Number(row.srs_done ?? 0),
    quiz_done: Number(row.quiz_done ?? 0),
    reading_done: Number(row.reading_done ?? 0),
    completed_at: row.completed_at ? String(row.completed_at) : null,
  };
}

export function emptyDailyLog(logDate: string): DailyLog {
  return {
    id: null,
    log_date: logDate,
    srs_done: 0,
    quiz_done: 0,
    reading_done: 0,
    completed_at: null,
  };
}

/**
 * Atomically increments one daily sprint counter and stamps completed_at
 * once all three daily targets are satisfied.
 */
export async function incrementDailyLogAtomic(
  sql: Sql,
  userId: string,
  logDate: string,
  field: DailyLogField,
  delta = 1
): Promise<DailyLog> {
  const srsDelta = field === 'srs_done' ? delta : 0;
  const quizDelta = field === 'quiz_done' ? delta : 0;
  const readingDelta = field === 'reading_done' ? delta : 0;

  const [row] = await sql<RawDailyLogRow[]>`
    insert into public.daily_logs (user_id, log_date, srs_done, quiz_done, reading_done)
    values (${userId}, ${logDate}::date, ${srsDelta}, ${quizDelta}, ${readingDelta})
    on conflict (user_id, log_date) do update set
      srs_done = public.daily_logs.srs_done + ${srsDelta},
      quiz_done = public.daily_logs.quiz_done + ${quizDelta},
      reading_done = public.daily_logs.reading_done + ${readingDelta}
    returning id, log_date::text as log_date, srs_done, quiz_done, reading_done, completed_at::text as completed_at
  `;

  if (
    row &&
    !row.completed_at &&
    row.srs_done >= DAILY_TARGETS.srs &&
    row.quiz_done >= DAILY_TARGETS.quiz &&
    row.reading_done >= DAILY_TARGETS.reading
  ) {
    const [completed] = await sql<RawDailyLogRow[]>`
      update public.daily_logs
      set completed_at = now()
      where id = ${row.id}
      returning id, log_date::text as log_date, srs_done, quiz_done, reading_done, completed_at::text as completed_at
    `;
    return normalizeDailyLogRow(completed ?? row);
  }

  return normalizeDailyLogRow(row);
}
