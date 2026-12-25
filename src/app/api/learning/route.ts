import { NextRequest, NextResponse } from 'next/server';
import { getLocalDateKey } from '@/lib/date';
import type {
  Difficulty,
  LearningCategory,
  LearningItem,
  LearningItemWithProgress,
  SrsRating,
  StudyProgress,
} from '@/lib/types';
import { requireApiAuth } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import {
  createLearningItemSchema,
  formatZodError,
  learningCategorySchema,
} from '@/lib/server/validation';

interface RawJoinedItem {
  id: string;
  user_id: string | null;
  category: string;
  difficulty: string | null;
  title: string | null;
  prompt: string;
  options: unknown;
  correct_option_index: number | null;
  answer: string;
  tags: string[] | null;
  created_at: string;
  p_id: string | null;
  p_user_id: string | null;
  p_next_review_at: string | null;
  p_interval_days: number | null;
  p_ease_factor: number | null;
  p_repetitions: number | null;
  p_last_result: string | null;
  p_is_mastered: boolean | null;
  p_last_counted_date: string | null;
  p_updated_at: string | null;
}

function normalizeOptions(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.map((opt) => String(opt));
}

function mapItem(row: RawJoinedItem): LearningItemWithProgress {
  const item: LearningItem = {
    id: row.id,
    user_id: row.user_id,
    category: row.category as LearningCategory,
    difficulty: (row.difficulty as Difficulty | null) ?? null,
    title: row.title,
    prompt: row.prompt,
    options: normalizeOptions(row.options),
    correct_option_index:
      row.correct_option_index === null ? null : Number(row.correct_option_index),
    answer: row.answer,
    tags: Array.isArray(row.tags) ? row.tags : [],
    created_at: row.created_at,
  };

  const progress: StudyProgress | null = row.p_id
    ? {
        id: row.p_id,
        user_id: row.p_user_id ?? '',
        item_id: row.id,
        next_review_at: row.p_next_review_at ?? new Date().toISOString(),
        interval_days: Number(row.p_interval_days ?? 1),
        ease_factor: Number(row.p_ease_factor ?? 2.5),
        repetitions: Number(row.p_repetitions ?? 0),
        last_result: (row.p_last_result as SrsRating | null) ?? null,
        is_mastered: Boolean(row.p_is_mastered),
        last_counted_date: row.p_last_counted_date
          ? row.p_last_counted_date.slice(0, 10)
          : null,
        updated_at: row.p_updated_at ?? new Date().toISOString(),
      }
    : null;

  return { ...item, progress };
}

function parseCategoriesParam(raw: string | null): LearningCategory[] | null {
  if (!raw) return null;
  const parsed: LearningCategory[] = [];
  for (const part of raw.split(',')) {
    const check = learningCategorySchema.safeParse(part.trim());
    if (check.success) parsed.push(check.data);
  }
  return parsed.length > 0 ? parsed : null;
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { searchParams } = request.nextUrl;
  const view = searchParams.get('view') ?? 'due';
  const categories = parseCategoriesParam(searchParams.get('categories'));
  const rawLimit = Number(searchParams.get('limit') ?? '5');
  const limit = Number.isFinite(rawLimit)
    ? Math.max(1, Math.min(50, Math.floor(rawLimit)))
    : 5;

  try {
    const sql = getDb();
    const todayWib = getLocalDateKey();

    if (view === 'due') {
      const rows = categories
        ? await sql<RawJoinedItem[]>`
            select
              li.id, li.user_id, li.category, li.difficulty, li.title, li.prompt,
              li.options, li.correct_option_index, li.answer, li.tags,
              li.created_at::text as created_at,
              sp.id as p_id, sp.user_id as p_user_id,
              sp.next_review_at::text as p_next_review_at,
              sp.interval_days as p_interval_days,
              sp.ease_factor as p_ease_factor,
              sp.repetitions as p_repetitions,
              sp.last_result as p_last_result,
              sp.is_mastered as p_is_mastered,
              sp.last_counted_date::text as p_last_counted_date,
              sp.updated_at::text as p_updated_at
            from public.learning_items li
            left join public.study_progress sp
              on sp.item_id = li.id and sp.user_id = ${auth.user.id}
            where (li.user_id is null or li.user_id = ${auth.user.id})
              and li.category = any(${categories})
              and coalesce(sp.is_mastered, false) = false
              and (sp.id is null or sp.next_review_at <= now())
            order by md5(li.id::text || ${todayWib}) asc
            limit ${limit}
          `
        : await sql<RawJoinedItem[]>`
            select
              li.id, li.user_id, li.category, li.difficulty, li.title, li.prompt,
              li.options, li.correct_option_index, li.answer, li.tags,
              li.created_at::text as created_at,
              sp.id as p_id, sp.user_id as p_user_id,
              sp.next_review_at::text as p_next_review_at,
              sp.interval_days as p_interval_days,
              sp.ease_factor as p_ease_factor,
              sp.repetitions as p_repetitions,
              sp.last_result as p_last_result,
              sp.is_mastered as p_is_mastered,
              sp.last_counted_date::text as p_last_counted_date,
              sp.updated_at::text as p_updated_at
            from public.learning_items li
            left join public.study_progress sp
              on sp.item_id = li.id and sp.user_id = ${auth.user.id}
            where (li.user_id is null or li.user_id = ${auth.user.id})
              and coalesce(sp.is_mastered, false) = false
              and (sp.id is null or sp.next_review_at <= now())
            order by md5(li.id::text || ${todayWib}) asc
            limit ${limit}
          `;

      return NextResponse.json({ items: rows.map(mapItem) }, { status: 200 });
    }

    if (view === 'mastered') {
      const rows = categories
        ? await sql<RawJoinedItem[]>`
            select
              li.id, li.user_id, li.category, li.difficulty, li.title, li.prompt,
              li.options, li.correct_option_index, li.answer, li.tags,
              li.created_at::text as created_at,
              sp.id as p_id, sp.user_id as p_user_id,
              sp.next_review_at::text as p_next_review_at,
              sp.interval_days as p_interval_days,
              sp.ease_factor as p_ease_factor,
              sp.repetitions as p_repetitions,
              sp.last_result as p_last_result,
              sp.is_mastered as p_is_mastered,
              sp.last_counted_date::text as p_last_counted_date,
              sp.updated_at::text as p_updated_at
            from public.learning_items li
            inner join public.study_progress sp
              on sp.item_id = li.id and sp.user_id = ${auth.user.id}
            where (li.user_id is null or li.user_id = ${auth.user.id})
              and li.category = any(${categories})
              and sp.is_mastered = true
            order by sp.updated_at desc
          `
        : await sql<RawJoinedItem[]>`
            select
              li.id, li.user_id, li.category, li.difficulty, li.title, li.prompt,
              li.options, li.correct_option_index, li.answer, li.tags,
              li.created_at::text as created_at,
              sp.id as p_id, sp.user_id as p_user_id,
              sp.next_review_at::text as p_next_review_at,
              sp.interval_days as p_interval_days,
              sp.ease_factor as p_ease_factor,
              sp.repetitions as p_repetitions,
              sp.last_result as p_last_result,
              sp.is_mastered as p_is_mastered,
              sp.last_counted_date::text as p_last_counted_date,
              sp.updated_at::text as p_updated_at
            from public.learning_items li
            inner join public.study_progress sp
              on sp.item_id = li.id and sp.user_id = ${auth.user.id}
            where (li.user_id is null or li.user_id = ${auth.user.id})
              and sp.is_mastered = true
            order by sp.updated_at desc
          `;

      return NextResponse.json({ items: rows.map(mapItem) }, { status: 200 });
    }

    const rows = categories
      ? await sql<RawJoinedItem[]>`
          select
            li.id, li.user_id, li.category, li.difficulty, li.title, li.prompt,
            li.options, li.correct_option_index, li.answer, li.tags,
            li.created_at::text as created_at,
            sp.id as p_id, sp.user_id as p_user_id,
            sp.next_review_at::text as p_next_review_at,
            sp.interval_days as p_interval_days,
            sp.ease_factor as p_ease_factor,
            sp.repetitions as p_repetitions,
            sp.last_result as p_last_result,
            sp.is_mastered as p_is_mastered,
            sp.last_counted_date::text as p_last_counted_date,
            sp.updated_at::text as p_updated_at
          from public.learning_items li
          left join public.study_progress sp
            on sp.item_id = li.id and sp.user_id = ${auth.user.id}
          where (li.user_id is null or li.user_id = ${auth.user.id})
            and li.category = any(${categories})
            and coalesce(sp.is_mastered, false) = false
          order by md5(li.id::text || ${todayWib}) asc
        `
      : await sql<RawJoinedItem[]>`
          select
            li.id, li.user_id, li.category, li.difficulty, li.title, li.prompt,
            li.options, li.correct_option_index, li.answer, li.tags,
            li.created_at::text as created_at,
            sp.id as p_id, sp.user_id as p_user_id,
            sp.next_review_at::text as p_next_review_at,
            sp.interval_days as p_interval_days,
            sp.ease_factor as p_ease_factor,
            sp.repetitions as p_repetitions,
            sp.last_result as p_last_result,
            sp.is_mastered as p_is_mastered,
            sp.last_counted_date::text as p_last_counted_date,
            sp.updated_at::text as p_updated_at
          from public.learning_items li
          left join public.study_progress sp
            on sp.item_id = li.id and sp.user_id = ${auth.user.id}
          where (li.user_id is null or li.user_id = ${auth.user.id})
            and coalesce(sp.is_mastered, false) = false
          order by md5(li.id::text || ${todayWib}) asc
        `;

    return NextResponse.json({ items: rows.map(mapItem) }, { status: 200 });
  } catch (error) {
    console.error('Learning items fetch error:', error);
    return jsonError('Unable to load learning items.', 500, 'INTERNAL_ERROR');
  }
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = createLearningItemSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const input = parsed.data;

  try {
    const sql = getDb();
    const [created] = await sql<RawJoinedItem[]>`
      insert into public.learning_items (
        user_id,
        category,
        difficulty,
        title,
        prompt,
        options,
        correct_option_index,
        answer,
        tags
      )
      values (
        ${auth.user.id},
        ${input.category},
        ${input.difficulty ?? null},
        ${input.title ?? null},
        ${input.prompt},
        ${input.options ? sql.json(input.options) : null},
        ${input.correct_option_index ?? null},
        ${input.answer},
        ${input.tags}
      )
      returning
        id, user_id, category, difficulty, title, prompt,
        options, correct_option_index, answer, tags,
        created_at::text as created_at,
        null::uuid as p_id, null::uuid as p_user_id,
        null::text as p_next_review_at, null::int as p_interval_days,
        null::double precision as p_ease_factor, null::int as p_repetitions,
        null::text as p_last_result, false as p_is_mastered,
        null::text as p_last_counted_date, null::text as p_updated_at
    `;

    return NextResponse.json({ item: mapItem(created) }, { status: 201 });
  } catch (error) {
    console.error('Create learning item error:', error);
    return jsonError('Unable to save learning item.', 500, 'INTERNAL_ERROR');
  }
}
