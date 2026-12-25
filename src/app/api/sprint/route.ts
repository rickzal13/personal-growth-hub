import { NextResponse } from 'next/server';
import { calculateStreak, getLocalDateKey } from '@/lib/date';
import { DAILY_TARGETS, type SprintSummary } from '@/lib/types';
import { requireApiAuth } from '@/lib/server/auth';
import {
  emptyDailyLog,
  normalizeDailyLogRow,
  type RawDailyLogRow,
} from '@/lib/server/dailyLog';
import { getDb } from '@/lib/server/db';
import { jsonError } from '@/lib/server/http';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  try {
    const sql = getDb();
    const todayKey = getLocalDateKey();

    const [logRows, dueRows] = await Promise.all([
      sql<RawDailyLogRow[]>`
        select id, log_date::text as log_date, srs_done, quiz_done, reading_done, completed_at::text as completed_at
        from public.daily_logs
        where user_id = ${auth.user.id}
        order by log_date desc
        limit 90
      `,
      sql<{ due_count: number }[]>`
        select count(*)::int as due_count
        from public.learning_items li
        left join public.study_progress sp
          on sp.item_id = li.id and sp.user_id = ${auth.user.id}
        where (li.user_id is null or li.user_id = ${auth.user.id})
          and coalesce(sp.is_mastered, false) = false
          and (sp.id is null or sp.next_review_at <= now())
      `,
    ]);

    const normalizedLogs = logRows.map(normalizeDailyLogRow);
    const todayLog =
      normalizedLogs.find((log) => log.log_date === todayKey) ??
      emptyDailyLog(todayKey);

    const payload: SprintSummary = {
      todayLog,
      streak: calculateStreak(normalizedLogs, todayKey),
      dueCount: Number(dueRows[0]?.due_count ?? 0),
      targets: { ...DAILY_TARGETS },
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    console.error('Sprint fetch error:', error);
    return jsonError(
      'Unable to load daily sprint summary.',
      500,
      'INTERNAL_ERROR'
    );
  }
}
