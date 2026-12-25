import { NextResponse } from 'next/server';
import { z } from 'zod';
import type {
  Difficulty,
  KnowledgeNote,
  LearningCategory,
  LearningItemWithProgress,
  NoteSourceType,
} from '@/lib/types';
import { shuffleMcqOptions, stripOptionLetterPrefix } from '@/lib/mcq';
import { runStructuredAi } from '@/lib/server/aiProvider';
import { ensureAiAccess, requireApiAuth } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { GeminiApiError } from '@/lib/server/gemini';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import {
  createLearningItemSchema,
  difficultySchema,
  formatZodError,
} from '@/lib/server/validation';

const historyItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(3000),
});

const interviewReqSchema = z.object({
  mode: z.literal('interview'),
  message: z.string().trim().min(1, 'Please type your answer.').max(4000),
  topic: z.string().trim().max(120).optional(),
  previousInteractionId: z.string().trim().max(200).nullable().optional(),
  history: z.array(historyItemSchema).max(16).optional(),
});

const generateQuizReqSchema = z.object({
  mode: z.literal('generate_quiz'),
  category: z.enum(['dsa', 'code_review', 'system_design']),
  difficulty: difficultySchema,
  topic: z.string().trim().max(160).optional(),
});

const bookSummaryReqSchema = z.object({
  mode: z.literal('book_summary'),
  title: z.string().trim().min(1, 'Title is required.').max(200),
  sourceType: z.enum(['book', 'article', 'general']).optional().default('book'),
  focus: z.string().trim().max(240).optional(),
  excerpt: z.string().trim().max(12000).optional(),
});

const aiRequestSchema = z.discriminatedUnion('mode', [
  interviewReqSchema,
  generateQuizReqSchema,
  bookSummaryReqSchema,
]);

// --- Output Schemas ---

const interviewOutputSchema = z.object({
  nextQuestion: z.string().trim().min(1),
  feedback: z.object({
    grammarCorrections: z.string().trim().min(1),
    nativeAlternative: z.string().trim().min(1),
    scoreNote: z.string().trim().min(1),
    vocabularyToSave: z
      .array(
        z.object({
          term: z.string().trim().min(1).max(80),
          meaning: z.string().trim().min(1).max(240),
          example: z.string().trim().min(1).max(300),
        })
      )
      .max(4),
  }),
});

const INTERVIEW_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    nextQuestion: { type: 'string' },
    feedback: {
      type: 'object',
      properties: {
        grammarCorrections: { type: 'string' },
        nativeAlternative: { type: 'string' },
        scoreNote: { type: 'string' },
        vocabularyToSave: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              term: { type: 'string' },
              meaning: { type: 'string' },
              example: { type: 'string' },
            },
            required: ['term', 'meaning', 'example'],
          },
        },
      },
      required: [
        'grammarCorrections',
        'nativeAlternative',
        'scoreNote',
        'vocabularyToSave',
      ],
    },
  },
  required: ['nextQuestion', 'feedback'],
};

const bookSummaryOutputSchema = z.object({
  title: z.string().trim().min(1).max(200),
  author_or_ref: z.string().trim().max(200).default(''),
  summary_md: z.string().trim().min(1).max(24000),
  action_items: z.array(z.string().trim().min(1).max(300)).max(6),
  tags: z.array(z.string().trim().min(1).max(40)).max(6),
});

const BOOK_SUMMARY_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    author_or_ref: { type: 'string' },
    summary_md: { type: 'string' },
    action_items: { type: 'array', items: { type: 'string' } },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'author_or_ref', 'summary_md', 'action_items', 'tags'],
};

function buildQuizJsonSchema(
  category: 'dsa' | 'code_review' | 'system_design'
): Record<string, unknown> {
  const isMcq = category !== 'system_design';
  return {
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
  };
}

interface RawItemRow {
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
}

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

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const aiBlocked = ensureAiAccess(auth.user);
  if (aiBlocked) return aiBlocked;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = aiRequestSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const payload = parsed.data;

  try {
    // 1. Live Mock Interview (multi-turn via previous_interaction_id)
    if (payload.mode === 'interview') {
      const topic = payload.topic?.trim() || 'Incident RCA';
      const systemInstruction = [
        'You are a friendly, sharp Senior Staff Backend Engineer conducting a realistic English mock interview and communication coaching session.',
        `Focus topic: ${topic}.`,
        'Evaluate the candidate answer honestly but encouragingly.',
        'Always respond with valid JSON matching the schema:',
        '- nextQuestion: one focused, natural follow-up interview question (or opening question if the candidate says start/hi).',
        '- feedback.grammarCorrections: specific grammar/word-choice tweaks in concise bullet-like prose (or "Clean phrasing — no major grammar issues." if strong).',
        '- feedback.nativeAlternative: rewrite the core of the candidate message into crisp, idiomatic Senior Engineer English.',
        '- feedback.scoreNote: brief 1-sentence evaluation covering structure, clarity, and technical depth.',
        '- feedback.vocabularyToSave: 1 to 3 high-value English terms or phrases worth saving to flashcards (each with term, concise meaning including Indonesian hint in parentheses, and 1 short backend sentence example).',
      ].join('\n');

      const aiResult = await runStructuredAi({
        task: 'interview',
        input: payload.message,
        history: payload.history,
        previousInteractionId: payload.previousInteractionId ?? null,
        systemInstruction,
        jsonSchema: INTERVIEW_JSON_SCHEMA,
        validator: interviewOutputSchema,
      });

      return NextResponse.json(
        {
          mode: 'interview',
          interactionId: aiResult.interactionId,
          nextQuestion: aiResult.data.nextQuestion,
          feedback: aiResult.data.feedback,
          providerUsed: aiResult.providerUsed,
          modelUsed: aiResult.modelUsed,
          fellBack: aiResult.fellBack,
        },
        { status: 200 }
      );
    }

    const sql = getDb();

    // 2. Generate Quiz / System Design Case (auto-persisted to personal learning_items)
    if (payload.mode === 'generate_quiz') {
      const { category, difficulty, topic } = payload;
      const isMcq = category !== 'system_design';

      const existingRows = await sql<{ title: string }[]>`
        select title from public.learning_items
        where (user_id is null or user_id = ${auth.user.id})
          and category = ${category}
          and title is not null
        order by created_at desc
        limit 30
      `;
      const existingTitles = existingRows.map((r) => r.title);

      const categoryGuide =
        category === 'code_review'
          ? 'Create 1 realistic production code review MCQ (Java, Go, or PostgreSQL SQL) with fenced code block in `prompt`. Must have exactly 4 plausible options and `correct_option_index` (0-3). Do NOT start `answer` with "Correct: A/B/C/D." — explain the technical reason directly.'
          : category === 'dsa'
            ? 'Create 1 practical backend-relevant DSA MCQ with exactly 4 options and `correct_option_index` (0-3). Do NOT start `answer` with "Correct: A/B/C/D." — explain the technical reason directly.'
            : 'Create 1 Senior Backend System Design case study. Set `options` to null and `correct_option_index` to null. Put structured Markdown trade-offs and ideal architecture in `answer`.';

      const promptLines = [
        `Generate 1 unique ${difficulty} ${category} item in clear English.`,
      ];
      if (topic) {
        promptLines.push(`Focus topic: ${topic}`);
      }
      if (existingTitles.length > 0) {
        promptLines.push(
          'Avoid duplicating these existing titles:',
          ...existingTitles.map((t) => `- ${t}`)
        );
      }

      const aiResult = await runStructuredAi({
        task: 'quiz',
        input: promptLines.join('\n'),
        systemInstruction: [
          'You are a Principal Backend Engineer writing crisp English interview practice items for mobile reading.',
          categoryGuide,
        ].join('\n\n'),
        jsonSchema: buildQuizJsonSchema(category),
        validator: createLearningItemSchema,
      });

      const generated = aiResult.data;
      const shuffled =
        isMcq &&
        generated.options &&
        generated.correct_option_index !== null &&
        generated.correct_option_index !== undefined
          ? shuffleMcqOptions(generated.options, generated.correct_option_index)
          : null;
      const cleanedAnswer = isMcq
        ? stripOptionLetterPrefix(generated.answer)
        : generated.answer;
      const normalizedTags = generated.tags
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 6);

      const [created] = await sql<RawItemRow[]>`
        insert into public.learning_items (
          user_id, category, difficulty, title, prompt,
          options, correct_option_index, answer, tags
        )
        values (
          ${auth.user.id},
          ${category},
          ${difficulty},
          ${generated.title ?? null},
          ${generated.prompt},
          ${shuffled ? sql.json(shuffled.options) : null},
          ${shuffled ? shuffled.correctOptionIndex : null},
          ${cleanedAnswer},
          ${normalizedTags}
        )
        returning
          id, user_id, category, difficulty, title, prompt,
          options, correct_option_index, answer, tags,
          created_at::text as created_at
      `;

      const item: LearningItemWithProgress = {
        id: created.id,
        user_id: created.user_id,
        category: created.category as LearningCategory,
        difficulty: (created.difficulty as Difficulty | null) ?? null,
        title: created.title,
        prompt: created.prompt,
        options: Array.isArray(created.options)
          ? created.options.map(String)
          : null,
        correct_option_index:
          created.correct_option_index === null
            ? null
            : Number(created.correct_option_index),
        answer: created.answer,
        tags: Array.isArray(created.tags) ? created.tags : [],
        created_at: created.created_at,
        progress: null,
      };

      return NextResponse.json(
        {
          mode: 'generate_quiz',
          item,
          providerUsed: aiResult.providerUsed,
          modelUsed: aiResult.modelUsed,
          fellBack: aiResult.fellBack,
        },
        { status: 201 }
      );
    }

    // 3. Book / Article Quick Summary (supports optional pasted excerpt)
    const { title, sourceType, focus, excerpt } = payload;
    const summaryPromptLines = [
      `Create a crisp, mobile-friendly English summary note for a Senior Backend Engineer.`,
      `- Title: ${title}`,
      `- Source type: ${sourceType}`,
    ];
    if (focus) {
      summaryPromptLines.push(`- Focus lens: ${focus}`);
    }
    if (excerpt) {
      summaryPromptLines.push(
        '',
        'Base your summary STRICTLY on the user-provided excerpt / highlights below (do not invent facts absent from it):',
        excerpt
      );
    } else {
      summaryPromptLines.push(
        '',
        'No excerpt was provided — write a concise, accurate high-level summary covering core ideas and practical trade-offs. Avoid fabricating obscure chapter quotes.'
      );
    }

    const aiResult = await runStructuredAi({
      task: 'summary',
      input: summaryPromptLines.join('\n'),
      systemInstruction: [
        'You are a concise technical book editor writing readable Markdown notes for a busy Senior Backend Engineer (5-minute daily reading).',
        'Use short headings, tight bullet points, and clear practical takeaways in `summary_md`.',
        'Provide 2-4 concrete `action_items` and 2-5 lowercase `tags`.',
      ].join('\n'),
      jsonSchema: BOOK_SUMMARY_JSON_SCHEMA,
      validator: bookSummaryOutputSchema,
    });

    const summary = aiResult.data;
    const normalizedTags = summary.tags
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 6);

    const [createdNote] = await sql<RawNoteRow[]>`
      insert into public.knowledge_notes (
        user_id, title, source_type, author_or_ref,
        summary_md, action_items, is_read, tags
      )
      values (
        ${auth.user.id},
        ${summary.title},
        ${sourceType},
        ${summary.author_or_ref || null},
        ${summary.summary_md},
        ${sql.json(summary.action_items)},
        false,
        ${normalizedTags}
      )
      returning
        id, user_id, title, source_type, author_or_ref, summary_md,
        action_items, is_read, first_read_at::text as first_read_at,
        tags, created_at::text as created_at
    `;

    const note: KnowledgeNote = {
      id: createdNote.id,
      user_id: createdNote.user_id,
      title: createdNote.title,
      source_type: (createdNote.source_type as NoteSourceType) ?? 'general',
      author_or_ref: createdNote.author_or_ref,
      summary_md: createdNote.summary_md,
      action_items: Array.isArray(createdNote.action_items)
        ? createdNote.action_items.map(String)
        : [],
      is_read: Boolean(createdNote.is_read),
      first_read_at: createdNote.first_read_at,
      tags: Array.isArray(createdNote.tags) ? createdNote.tags : [],
      created_at: createdNote.created_at,
    };

    return NextResponse.json(
      {
        mode: 'book_summary',
        note,
        providerUsed: aiResult.providerUsed,
        modelUsed: aiResult.modelUsed,
        fellBack: aiResult.fellBack,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof GeminiApiError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error('AI route error:', error);
    return jsonError('Unable to process AI request right now.', 500, 'INTERNAL_ERROR');
  }
}
