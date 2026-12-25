import type { Sql } from 'postgres';
import { NextResponse } from 'next/server';
import { getLocalDateKey } from '@/lib/date';
import { calculateNextSrs } from '@/lib/srs';
import type { SrsRating, StudyProgress } from '@/lib/types';
import { requireApiAuth } from '@/lib/server/auth';
import {
  emptyDailyLog,
  incrementDailyLogAtomic,
  normalizeDailyLogRow,
  type RawDailyLogRow,
} from '@/lib/server/dailyLog';
import { getDb } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import { formatZodError, submitSrsReviewSchema } from '@/lib/server/validation';

interface ProgressRow {
  id: string;
  user_id: string;
  item_id: string;
  next_review_at: string;
  interval_days: number;
  ease_factor: number;
  repetitions: number;
  last_result: SrsRating | null;
  is_mastered: boolean;
  last_counted_date: string | null;
  updated_at: string;
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = submitSrsReviewSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const { itemId, action, countInDailyLog } = parsed.data;
  const todayWib = getLocalDateKey();

  try {
    const sql = getDb();

    const result = await sql.begin(async (tx) => {
      const txSql = tx as unknown as Sql;

      const itemExists = await txSql<{ id: string }[]>`
        select id from public.learning_items
        where id = ${itemId}
          and (user_id is null or user_id = ${auth.user.id})
        limit 1
      `;

      if (itemExists.length === 0) {
        return { notFound: true as const };
      }

      const existingRows = await txSql<ProgressRow[]>`
        select
          id, user_id, item_id,
          next_review_at::text as next_review_at,
          interval_days, ease_factor, repetitions, last_result,
          is_mastered,
          last_counted_date::text as last_counted_date,
          updated_at::text as updated_at
        from public.study_progress
        where user_id = ${auth.user.id} and item_id = ${itemId}
        for update
      `;

      const existing = existingRows[0] ?? null;
      const alreadyCountedToday =
        existing?.last_counted_date?.slice(0, 10) === todayWib;

      const now = new Date();
      let isMastered = false;
      let lastResult: SrsRating = 'requeue';
      let nextReviewAt = now.toISOString();
      let intervalDays = 1;
      let easeFactor = existing?.ease_factor ?? 2.5;
      let repetitions = existing?.repetitions ?? 0;
      let lastCountedDate: string | null = existing?.last_counted_date
        ? existing.last_counted_date.slice(0, 10)
        : null;

      if (action === 'requeue') {
        const calc = calculateNextSrs('requeue', existing, now);
        isMastered = false;
        lastResult = 'requeue';
        nextReviewAt = now.toISOString();
        intervalDays = calc.interval_days;
        easeFactor = calc.ease_factor;
        repetitions = calc.repetitions;
      } else if (action === 'next') {
        const calc = calculateNextSrs('mastered', existing, now);
        isMastered = true;
        lastResult = 'mastered';
        nextReviewAt = calc.next_review_at;
        intervalDays = calc.interval_days;
        easeFactor = calc.ease_factor;
        repetitions = calc.repetitions;
        if (countInDailyLog) {
          lastCountedDate = todayWib;
        }
      } else {
        // reset: bring mastered item back into the active queue
        isMastered = false;
        lastResult = 'requeue';
        nextReviewAt = now.toISOString();
        intervalDays = 1;
        repetitions = 0;
      }

      const [saved] = await txSql<ProgressRow[]>`
        insert into public.study_progress (
          user_id,
          item_id,
          next_review_at,
          interval_days,
          ease_factor,
          repetitions,
          last_result,
          is_mastered,
          last_counted_date,
          updated_at
        )
        values (
          ${auth.user.id},
          ${itemId},
          ${nextReviewAt}::timestamptz,
          ${intervalDays},
          ${easeFactor},
          ${repetitions},
          ${lastResult},
          ${isMastered},
          ${lastCountedDate}::date,
          now()
        )
        on conflict (user_id, item_id) do update set
          next_review_at = excluded.next_review_at,
          interval_days = excluded.interval_days,
          ease_factor = excluded.ease_factor,
          repetitions = excluded.repetitions,
          last_result = excluded.last_result,
          is_mastered = excluded.is_mastered,
          last_counted_date = excluded.last_counted_date,
          updated_at = now()
        returning
          id, user_id, item_id,
          next_review_at::text as next_review_at,
          interval_days, ease_factor, repetitions, last_result,
          is_mastered,
          last_counted_date::text as last_counted_date,
          updated_at::text as updated_at
      `;

      const shouldIncrementDailyLog =
        action === 'next' && countInDailyLog && !alreadyCountedToday;

      let todayLog;
      if (shouldIncrementDailyLog) {
        todayLog = await incrementDailyLogAtomic(
          txSql,
          auth.user.id,
          todayWib,
          'srs_done',
          1
        );
      } else {
        const logRows = await txSql<RawDailyLogRow[]>`
          select id, log_date::text as log_date, srs_done, quiz_done, reading_done, completed_at::text as completed_at
          from public.daily_logs
          where user_id = ${auth.user.id} and log_date = ${todayWib}::date
          limit 1
        `;
        todayLog = logRows[0]
          ? normalizeDailyLogRow(logRows[0])
          : emptyDailyLog(todayWib);
      }

      const progress: StudyProgress = {
        ...saved,
        is_mastered: Boolean(saved.is_mastered),
        last_counted_date: saved.last_counted_date
          ? saved.last_counted_date.slice(0, 10)
          : null,
      };

      return {
        notFound: false as const,
        progress,
        todayLog,
        countedInDailyLog: shouldIncrementDailyLog,
        requeued: action === 'requeue',
      };
    });

    if (result.notFound) {
      return jsonError('Learning item not found.', 404, 'NOT_FOUND');
    }

    return NextResponse.json(
      {
        progress: result.progress,
        todayLog: result.todayLog,
        countedInDailyLog: result.countedInDailyLog,
        requeued: result.requeued,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('SRS review error:', error);
    return jsonError('Unable to save review progress.', 500, 'INTERNAL_ERROR');
  }
}
