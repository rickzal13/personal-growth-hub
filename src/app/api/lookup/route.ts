import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureAiAccess, requireApiAuth } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { GeminiApiError, runStructuredGemini } from '@/lib/server/gemini';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import { formatZodError } from '@/lib/server/validation';

const lookupRequestSchema = z.object({
  word: z.string().trim().min(1, 'Word is required.').max(64),
  context: z.string().trim().max(400).optional(),
});

const glossaryAiOutputSchema = z.object({
  meaning_id: z.string().trim().min(1).max(300),
  part_of_speech: z.string().trim().min(1).max(40),
  example_en: z.string().trim().min(1).max(300),
});

const GLOSSARY_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    meaning_id: { type: 'string' },
    part_of_speech: { type: 'string' },
    example_en: { type: 'string' },
  },
  required: ['meaning_id', 'part_of_speech', 'example_en'],
};

const LOOKUP_MODEL_CHAIN = [
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
];

interface GlossaryRow {
  word: string;
  meaning_id: string;
  part_of_speech: string | null;
  example_en: string | null;
  model_used: string | null;
}

function normalizeLookupWord(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .slice(0, 48);
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = lookupRequestSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const word = normalizeLookupWord(parsed.data.word);
  if (!word) {
    return jsonError('Please tap a valid English word.', 400, 'INVALID_WORD');
  }

  try {
    const sql = getDb();

    // 1. Check shared Postgres cache first (fast & free)
    const cachedRows = await sql<GlossaryRow[]>`
      select word, meaning_id, part_of_speech, example_en, model_used
      from public.word_glossary
      where word = ${word}
      limit 1
    `;

    if (cachedRows.length > 0) {
      return NextResponse.json(
        { entry: cachedRows[0], cached: true },
        { status: 200 }
      );
    }

    // 2. Cache miss -> require approved AI access before spending Gemini tokens
    const aiBlocked = ensureAiAccess(auth.user);
    if (aiBlocked) return aiBlocked;

    const promptLines = [
      `Define the English word/term "${word}" for an Indonesian Senior Backend Software Engineer.`,
    ];
    if (parsed.data.context) {
      promptLines.push(`Context sentence: "${parsed.data.context}"`);
    }
    promptLines.push(
      'Return JSON with:',
      '- meaning_id: concise, natural Indonesian meaning (1-8 words; include technical nuance if relevant)',
      '- part_of_speech: short label like "noun", "verb", "adj", "adv", "term", or "phrase"',
      '- example_en: 1 short, natural backend-engineering English sentence using the word'
    );

    const aiResult = await runStructuredGemini({
      input: promptLines.join('\n'),
      systemInstruction:
        'You are a concise, accurate English-to-Indonesian technical dictionary for Senior Backend Engineers.',
      jsonSchema: GLOSSARY_JSON_SCHEMA,
      validator: glossaryAiOutputSchema,
      models: LOOKUP_MODEL_CHAIN,
      timeoutMs: 12_000,
    });

    const entry: GlossaryRow = {
      word,
      meaning_id: aiResult.data.meaning_id,
      part_of_speech: aiResult.data.part_of_speech,
      example_en: aiResult.data.example_en,
      model_used: aiResult.modelUsed,
    };

    // 3. Persist in shared cache safely (race-proof)
    await sql`
      insert into public.word_glossary (
        word, meaning_id, part_of_speech, example_en, model_used
      )
      values (
        ${entry.word},
        ${entry.meaning_id},
        ${entry.part_of_speech},
        ${entry.example_en},
        ${entry.model_used}
      )
      on conflict (word) do nothing
    `;

    return NextResponse.json({ entry, cached: false }, { status: 200 });
  } catch (error) {
    if (error instanceof GeminiApiError) {
      return jsonError(error.message, error.status, error.code);
    }
    console.error('Word lookup error:', error);
    return jsonError('Unable to translate word right now.', 500, 'INTERNAL_ERROR');
  }
}
