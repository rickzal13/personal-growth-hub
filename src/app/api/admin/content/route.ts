import type { Sql } from 'postgres';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { shuffleMcqOptions, stripOptionLetterPrefix } from '@/lib/mcq';
import { runStructuredAi } from '@/lib/server/aiProvider';
import { requireSuperAdmin } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { GeminiApiError } from '@/lib/server/gemini';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import {
  createLearningItemSchema,
  difficultySchema,
  formatZodError,
  learningCategorySchema,
} from '@/lib/server/validation';

const uuidSchema = z.uuid('Invalid item ID.');

const generateBatchSchema = z.object({
  mode: z.literal('generate_batch'),
  category: learningCategorySchema,
  difficulty: difficultySchema,
  count: z.union([z.literal(3), z.literal(5), z.literal(10)]).default(5),
  topic: z.string().trim().max(160).optional(),
});

const saveBatchSchema = z.object({
  mode: z.literal('save_batch'),
  items: z
    .array(createLearningItemSchema)
    .min(1, 'Select at least 1 item to save.')
    .max(50, 'Maximum 50 items per save.'),
});

const contentActionSchema = z.discriminatedUnion('mode', [
  generateBatchSchema,
  saveBatchSchema,
]);

const generatedBatchOutputSchema = z.object({
  items: z.array(createLearningItemSchema).min(1),
});

interface ContentListItem {
  id: string;
  category: string;
  difficulty: string | null;
  title: string | null;
  tags: string[];
  created_at: string;
}

function buildCategoryGuidance(category: string): string {
  switch (category) {
    case 'code_review':
      return 'Write realistic production-grade code review MCQs (Java, Go, or PostgreSQL SQL) with fenced code blocks in `prompt`, focusing on concurrency bugs, memory/goroutine leaks, transaction isolation, precision, or indexing traps. Every item MUST have exactly 4 plausible options and `correct_option_index` (0-3). Vary the correct option index naturally. Do NOT start `answer` with "Correct: A/B/C/D." — explain the technical reason directly.';
    case 'dsa':
      return 'Write practical backend-relevant DSA MCQs (complexity, sliding window, hashing, intervals, heaps, graphs, consistent hashing, rate-limiting structures). Every item MUST have exactly 4 options and `correct_option_index` (0-3). Vary the correct option index naturally. Do NOT start `answer` with "Correct: A/B/C/D." — explain the technical reason directly.';
    case 'system_design':
      return 'Write concise Senior Backend System Design case studies (payments, ISO 8583, distributed locks, outbox, Kafka, idempotency, observability, multi-region HA). Set `options` to null and `correct_option_index` to null. Put structured Markdown trade-offs and ideal architecture in `answer`.';
    case 'english_interview':
      return 'Write realistic Senior/Staff Engineer English interview prompt cards (incident RCA, diplomatic pushback, architecture trade-offs, behavioral ownership, clarifying questions). Set `options` to null and `correct_option_index` to null. Put crisp natural English phrasing + framing pattern in `answer`.';
    case 'english_vocab':
      return 'Write high-leverage engineering/workplace English vocabulary cards (e.g., blast radius, backpressure, toil, footgun, ratchet, table stakes). Set `options` to null and `correct_option_index` to null. Put a clear definition + 1 natural backend sentence in `answer`.';
    default:
      return 'Generate concise, high-signal English learning items for a Senior Backend Engineer.';
  }
}

function buildBatchJsonSchema(category: string, isMcq: boolean): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            category: { type: 'string', enum: [category] },
            difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
            title: { type: 'string' },
            prompt: { type: 'string' },
            options: isMcq
              ? { type: 'array', items: { type: 'string' }, minItems: 4, maxItems: 4 }
              : { type: 'null' },
            correct_option_index: isMcq
              ? { type: 'integer', minimum: 0, maximum: 3 }
              : { type: 'null' },
            answer: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'category',
            'difficulty',
            'title',
            'prompt',
            'options',
            'correct_option_index',
            'answer',
            'tags',
          ],
        },
      },
    },
    required: ['items'],
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const rawCategory = request.nextUrl.searchParams.get('category');
  const parsedCategory =
    rawCategory && rawCategory !== 'all'
      ? learningCategorySchema.safeParse(rawCategory)
      : null;
  const category = parsedCategory?.success ? parsedCategory.data : null;

  try {
    const sql = getDb();
    const [countsRows, items] = await Promise.all([
      sql<{ global_items: number; by_category: Record<string, number> | null }[]>`
        select
          (select count(*)::int from public.learning_items where user_id is null) as global_items,
          (
            select coalesce(jsonb_object_agg(category, cnt), '{}'::jsonb)
            from (
              select category, count(*)::int as cnt
              from public.learning_items
              where user_id is null
              group by category
            ) t
          ) as by_category
      `,
      category
        ? sql<ContentListItem[]>`
            select id, category, difficulty, title, tags, created_at::text as created_at
            from public.learning_items
            where user_id is null and category = ${category}
            order by created_at desc
            limit 60
          `
        : sql<ContentListItem[]>`
            select id, category, difficulty, title, tags, created_at::text as created_at
            from public.learning_items
            where user_id is null
            order by created_at desc
            limit 60
          `,
    ]);

    return NextResponse.json(
      {
        globalCount: countsRows[0]?.global_items ?? 0,
        byCategory: countsRows[0]?.by_category ?? {},
        items: items.map((row) => ({
          ...row,
          tags: Array.isArray(row.tags) ? row.tags : [],
        })),
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Content manager GET error:', error);
    return jsonError('Unable to load master bank.', 500, 'INTERNAL_ERROR');
  }
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = contentActionSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const payload = parsed.data;

  try {
    const sql = getDb();

    if (payload.mode === 'generate_batch') {
      const { category, difficulty, count, topic } = payload;
      const isMcq = category === 'dsa' || category === 'code_review';

      const existingTitlesRows = await sql<{ title: string }[]>`
        select title
        from public.learning_items
        where user_id is null
          and category = ${category}
          and title is not null
        order by created_at desc
        limit 50
      `;
      const existingTitles = existingTitlesRows.map((r) => r.title);

      const systemInstruction = [
        'You are a Principal Backend Engineer and technical interviewer writing high-signal English study material for GrowthOS.',
        'All titles, prompts, options, answers, and tags MUST be in clear, natural English.',
        'Keep every item concise enough to review comfortably on a mobile screen in under 90 seconds.',
        'Ensure factual precision — never invent fake APIs, impossible complexities, or contradictory answer keys.',
        buildCategoryGuidance(category),
      ].join('\n\n');

      const userPromptLines = [
        `Generate exactly ${count} unique items for:`,
        `- category: ${category}`,
        `- difficulty: ${difficulty}`,
      ];
      if (topic) {
        userPromptLines.push(`- focus topic: ${topic}`);
      }
      if (existingTitles.length > 0) {
        userPromptLines.push(
          '',
          'Avoid duplicating or paraphrasing any of these existing titles:',
          ...existingTitles.map((t) => `- ${t}`)
        );
      }

      const aiResult = await runStructuredAi({
        task: 'batch',
        input: userPromptLines.join('\n'),
        systemInstruction,
        jsonSchema: buildBatchJsonSchema(category, isMcq),
        validator: generatedBatchOutputSchema,
        timeoutMs: 28_000,
      });

      const normalizedItems = aiResult.data.items.slice(0, count).map((item) => {
        if (isMcq && item.options && item.correct_option_index !== null && item.correct_option_index !== undefined) {
          const shuffled = shuffleMcqOptions(
            item.options,
            item.correct_option_index
          );
          return {
            ...item,
            category,
            difficulty,
            options: shuffled.options,
            correct_option_index: shuffled.correctOptionIndex,
            answer: stripOptionLetterPrefix(item.answer),
            tags: item.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 6),
          };
        }
        return {
          ...item,
          category,
          difficulty,
          options: null,
          correct_option_index: null,
          tags: item.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 6),
        };
      });

      return NextResponse.json(
        {
          items: normalizedItems,
          providerUsed: aiResult.providerUsed,
          modelUsed: aiResult.modelUsed,
          primaryModel: aiResult.primaryTarget,
          fellBack: aiResult.fellBack,
          attempts: aiResult.attempts,
        },
        { status: 200 }
      );
    }

    // mode === 'save_batch' -> ALWAYS Global (user_id = NULL)
    const saved = await sql.begin(async (tx) => {
      const txSql = tx as unknown as Sql;
      let inserted = 0;
      let skipped = 0;

      for (const item of payload.items) {
        if (item.title) {
          const existing = await txSql<{ id: string }[]>`
            select id from public.learning_items
            where user_id is null
              and category = ${item.category}
              and title = ${item.title}
            limit 1
          `;
          if (existing.length > 0) {
            skipped += 1;
            continue;
          }
        }

        await txSql`
          insert into public.learning_items (
            user_id, category, difficulty, title, prompt,
            options, correct_option_index, answer, tags
          )
          values (
            null,
            ${item.category},
            ${item.difficulty ?? null},
            ${item.title ?? null},
            ${item.prompt},
            ${item.options ? txSql.json(item.options) : null},
            ${item.correct_option_index ?? null},
            ${item.answer},
            ${item.tags}
          )
        `;
        inserted += 1;
      }

      return { inserted, skipped };
    });

    return NextResponse.json(saved, { status: 201 });
  } catch (error) {
    if (error instanceof GeminiApiError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error('Content manager POST error:', error);
    return jsonError('Unable to process content request.', 500, 'INTERNAL_ERROR');
  }
}

export async function DELETE(request: NextRequest) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const rawId = request.nextUrl.searchParams.get('id');
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    return jsonError('Valid item id is required.', 400, 'VALIDATION_ERROR');
  }

  try {
    const sql = getDb();
    const deleted = await sql<{ id: string }[]>`
      delete from public.learning_items
      where id = ${parsed.data}
        and user_id is null
      returning id
    `;

    if (deleted.length === 0) {
      return jsonError('Global item not found.', 404, 'NOT_FOUND');
    }

    return NextResponse.json({ deletedId: deleted[0].id }, { status: 200 });
  } catch (error) {
    console.error('Content manager DELETE error:', error);
    return jsonError('Unable to delete item.', 500, 'INTERNAL_ERROR');
  }
}
