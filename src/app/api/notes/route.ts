import type { Sql } from 'postgres';
import { NextRequest, NextResponse } from 'next/server';
import { getLocalDateKey } from '@/lib/date';
import type { KnowledgeNote, NoteSourceType } from '@/lib/types';
import { requireApiAuth } from '@/lib/server/auth';
import {
  emptyDailyLog,
  incrementDailyLogAtomic,
  normalizeDailyLogRow,
  type RawDailyLogRow,
} from '@/lib/server/dailyLog';
import { getDb } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import {
  createNoteSchema,
  formatZodError,
  noteSourceTypeSchema,
  patchNoteSchema,
} from '@/lib/server/validation';

interface RawNoteRow {
  id: string;
  user_id: string;
  title: string;
  source_type: string;
  author_or_ref: string | null;
  summary_md: string;
  action_items: unknown;
  is_read: boolean;
  first_read_at: string | null;
  tags: string[] | null;
  created_at: string;
}

function mapNote(row: RawNoteRow): KnowledgeNote {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    source_type: (row.source_type as NoteSourceType) ?? 'general',
    author_or_ref: row.author_or_ref,
    summary_md: row.summary_md,
    action_items: Array.isArray(row.action_items)
      ? row.action_items.map(String)
      : [],
    is_read: Boolean(row.is_read),
    first_read_at: row.first_read_at,
    tags: Array.isArray(row.tags) ? row.tags : [],
    created_at: row.created_at,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const { searchParams } = request.nextUrl;
  const rawType = searchParams.get('sourceType');
  const tagFilter = searchParams.get('tag')?.trim() || null;

  const parsedType =
    rawType && rawType !== 'all' ? noteSourceTypeSchema.safeParse(rawType) : null;
  const sourceType = parsedType?.success ? parsedType.data : null;

  try {
    const sql = getDb();
    const rows =
      sourceType && tagFilter
        ? await sql<RawNoteRow[]>`
            select
              id, user_id, title, source_type, author_or_ref, summary_md,
              action_items, is_read, first_read_at::text as first_read_at,
              tags, created_at::text as created_at
            from public.knowledge_notes
            where user_id = ${auth.user.id}
              and source_type = ${sourceType}
              and ${tagFilter} = any(tags)
            order by created_at desc
          `
        : sourceType
          ? await sql<RawNoteRow[]>`
              select
                id, user_id, title, source_type, author_or_ref, summary_md,
                action_items, is_read, first_read_at::text as first_read_at,
                tags, created_at::text as created_at
              from public.knowledge_notes
              where user_id = ${auth.user.id}
                and source_type = ${sourceType}
              order by created_at desc
            `
          : tagFilter
            ? await sql<RawNoteRow[]>`
                select
                  id, user_id, title, source_type, author_or_ref, summary_md,
                  action_items, is_read, first_read_at::text as first_read_at,
                  tags, created_at::text as created_at
                from public.knowledge_notes
                where user_id = ${auth.user.id}
                  and ${tagFilter} = any(tags)
                order by created_at desc
              `
            : await sql<RawNoteRow[]>`
                select
                  id, user_id, title, source_type, author_or_ref, summary_md,
                  action_items, is_read, first_read_at::text as first_read_at,
                  tags, created_at::text as created_at
                from public.knowledge_notes
                where user_id = ${auth.user.id}
                order by created_at desc
              `;

    return NextResponse.json({ notes: rows.map(mapNote) }, { status: 200 });
  } catch (error) {
    console.error('Notes fetch error:', error);
    return jsonError('Unable to load notes.', 500, 'INTERNAL_ERROR');
  }
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = createNoteSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const input = parsed.data;

  try {
    const sql = getDb();
    const [created] = await sql<RawNoteRow[]>`
      insert into public.knowledge_notes (
        user_id,
        title,
        source_type,
        author_or_ref,
        summary_md,
        action_items,
        is_read,
        tags
      )
      values (
        ${auth.user.id},
        ${input.title},
        ${input.source_type},
        ${input.author_or_ref ?? null},
        ${input.summary_md},
        ${sql.json(input.action_items)},
        false,
        ${input.tags}
      )
      returning
        id, user_id, title, source_type, author_or_ref, summary_md,
        action_items, is_read, first_read_at::text as first_read_at,
        tags, created_at::text as created_at
    `;

    return NextResponse.json({ note: mapNote(created) }, { status: 201 });
  } catch (error) {
    console.error('Create note error:', error);
    return jsonError('Unable to create note.', 500, 'INTERNAL_ERROR');
  }
}

export async function PATCH(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = patchNoteSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const { id, is_read, action_items } = parsed.data;
  const todayWib = getLocalDateKey();

  try {
    const sql = getDb();
    const result = await sql.begin(async (tx) => {
      const txSql = tx as unknown as Sql;

      const existingRows = await txSql<RawNoteRow[]>`
        select
          id, user_id, title, source_type, author_or_ref, summary_md,
          action_items, is_read, first_read_at::text as first_read_at,
          tags, created_at::text as created_at
        from public.knowledge_notes
        where id = ${id} and user_id = ${auth.user.id}
        for update
      `;

      const existing = existingRows[0];
      if (!existing) {
        return { notFound: true as const };
      }

      const nextIsRead = is_read !== undefined ? is_read : existing.is_read;
      const shouldIncrementReading =
        is_read === true && existing.first_read_at === null;
      const nextActionItems =
        action_items !== undefined
          ? action_items
          : Array.isArray(existing.action_items)
            ? existing.action_items.map(String)
            : [];

      const [updated] = await txSql<RawNoteRow[]>`
        update public.knowledge_notes
        set
          is_read = ${nextIsRead},
          first_read_at = case
            when ${shouldIncrementReading} then now()
            else first_read_at
          end,
          action_items = ${txSql.json(nextActionItems)}
        where id = ${id} and user_id = ${auth.user.id}
        returning
          id, user_id, title, source_type, author_or_ref, summary_md,
          action_items, is_read, first_read_at::text as first_read_at,
          tags, created_at::text as created_at
      `;

      let todayLog;
      if (shouldIncrementReading) {
        todayLog = await incrementDailyLogAtomic(
          txSql,
          auth.user.id,
          todayWib,
          'reading_done',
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

      return {
        notFound: false as const,
        note: mapNote(updated),
        todayLog,
        countedInDailyLog: shouldIncrementReading,
      };
    });

    if (result.notFound) {
      return jsonError('Note not found.', 404, 'NOT_FOUND');
    }

    return NextResponse.json(
      {
        note: result.note,
        todayLog: result.todayLog,
        countedInDailyLog: result.countedInDailyLog,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Update note error:', error);
    return jsonError('Unable to update note.', 500, 'INTERNAL_ERROR');
  }
}
