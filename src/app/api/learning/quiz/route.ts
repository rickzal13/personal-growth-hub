import type { Sql } from 'postgres';
import { NextResponse } from 'next/server';
import { getLocalDateKey } from '@/lib/date';
import { requireApiAuth } from '@/lib/server/auth';
import { incrementDailyLogAtomic } from '@/lib/server/dailyLog';
import { getDb } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import { formatZodError, submitQuizSchema } from '@/lib/server/validation';

interface QuizRow {
  id: string;
  correct_option_index: number | null;
  answer: string;
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = submitQuizSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const { itemId, selectedIndex } = parsed.data;
  const todayWib = getLocalDateKey();

  try {
    const sql = getDb();

    const result = await sql.begin(async (tx) => {
      const txSql = tx as unknown as Sql;

      const rows = await txSql<QuizRow[]>`
        select id, correct_option_index, answer
        from public.learning_items
        where id = ${itemId}
          and (user_id is null or user_id = ${auth.user.id})
        limit 1
      `;

      const item = rows[0];
      if (!item || item.correct_option_index === null) {
        return { notFound: true as const };
      }

      const correctOptionIndex = Number(item.correct_option_index);
      const isCorrect = selectedIndex === correctOptionIndex;

      const todayLog = await incrementDailyLogAtomic(
        txSql,
        auth.user.id,
        todayWib,
        'quiz_done',
        1
      );

      return {
        notFound: false as const,
        isCorrect,
        correctOptionIndex,
        explanation: item.answer,
        todayLog,
      };
    });

    if (result.notFound) {
      return jsonError('Quiz item not found.', 404, 'NOT_FOUND');
    }

    return NextResponse.json(
      {
        isCorrect: result.isCorrect,
        correctOptionIndex: result.correctOptionIndex,
        explanation: result.explanation,
        todayLog: result.todayLog,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Quiz submit error:', error);
    return jsonError('Unable to submit quiz answer.', 500, 'INTERNAL_ERROR');
  }
}
