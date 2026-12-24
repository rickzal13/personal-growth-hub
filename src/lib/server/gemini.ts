import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

export const DEFAULT_PRIMARY_MODEL = 'gemini-4-carbon';
export const DEFAULT_FALLBACK_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

export class GeminiApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 502, code = 'GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiApiError';
    this.status = status;
    this.code = code;
  }
}

export interface GeminiRunResult<T> {
  data: T;
  modelUsed: string;
  primaryModel: string;
  fellBack: boolean;
  interactionId: string;
  attempts: { model: string; reason: string }[];
}

export interface StructuredGeminiOptions<T> {
  input: string;
  systemInstruction: string;
  jsonSchema: Record<string, unknown>;
  validator: z.ZodType<T>;
  previousInteractionId?: string | null;
  timeoutMs?: number;
  models?: string[];
}

interface RawInteractionStep {
  type?: string;
  content?: Array<{ type?: string; text?: string }>;
}

interface RawInteraction {
  id?: string;
  steps?: RawInteractionStep[];
}

export function getModelChain(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;

  const envList = process.env.GEMINI_FALLBACK_MODELS?.split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const legacyFallback = process.env.GEMINI_FALLBACK_MODEL?.trim();

  const fallbacks =
    envList && envList.length > 0
      ? envList
      : legacyFallback
        ? [legacyFallback, ...DEFAULT_FALLBACK_MODELS]
        : [...DEFAULT_FALLBACK_MODELS];

  const deduped: string[] = [];
  for (const model of [primary, ...fallbacks]) {
    if (model && !deduped.includes(model)) {
      deduped.push(model);
    }
  }
  return deduped;
}

export function extractJsonTextFromInteraction(
  interaction: RawInteraction
): string {
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) {
      continue;
    }
    const textParts = step.content
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text ?? '');
    const combined = textParts.join('').trim();
    if (combined) {
      return combined;
    }
  }
  throw new GeminiApiError(
    'Gemini returned an empty response.',
    502,
    'EMPTY_RESPONSE'
  );
}

function getErrorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  if ('status' in error && typeof (error as { status: unknown }).status === 'number') {
    return (error as { status: number }).status;
  }
  if (
    'statusCode' in error &&
    typeof (error as { statusCode: unknown }).statusCode === 'number'
  ) {
    return (error as { statusCode: number }).statusCode;
  }
  return null;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function isInteractionExpiredError(
  error: unknown,
  hadPreviousInteractionId: boolean
): boolean {
  if (!hadPreviousInteractionId) return false;
  const status = getErrorStatus(error);
  const msg = getErrorMessage(error).toLowerCase();
  if (
    msg.includes('interaction') &&
    (msg.includes('not found') ||
      msg.includes('expired') ||
      msg.includes('invalid'))
  ) {
    return true;
  }
  return status === 404 && msg.includes('previous');
}

export function shouldFallbackGeminiError(error: unknown): {
  fallback: boolean;
  reason: string;
} {
  const status = getErrorStatus(error);
  const msg = getErrorMessage(error).toLowerCase();

  if (
    msg.includes('api_key_invalid') ||
    msg.includes('invalid api key') ||
    msg.includes('api key not valid')
  ) {
    return { fallback: false, reason: 'invalid_api_key' };
  }

  if (error instanceof Error && error.name === 'AbortError') {
    return { fallback: true, reason: 'timeout' };
  }
  if (msg.includes('timeout') || msg.includes('timed out')) {
    return { fallback: true, reason: 'timeout' };
  }
  if (
    status === 429 ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('token')
  ) {
    return { fallback: true, reason: 'rate_limit_or_quota' };
  }
  if (
    status === 403 ||
    status === 404 ||
    msg.includes('not available on the free tier') ||
    msg.includes('model not found') ||
    msg.includes('not supported') ||
    msg.includes('billing')
  ) {
    return { fallback: true, reason: 'model_unavailable' };
  }
  if (status !== null && status >= 500) {
    return { fallback: true, reason: `server_${status}` };
  }

  return { fallback: false, reason: 'non_retryable' };
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Gemini request timed out after ${timeoutMs}ms.`);
      err.name = 'AbortError';
      reject(err);
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runStructuredGemini<T>(
  options: StructuredGeminiOptions<T>
): Promise<GeminiRunResult<T>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured in your environment.',
      503,
      'MISSING_API_KEY'
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const models = options.models && options.models.length > 0
    ? options.models
    : getModelChain();
  const primaryModel = models[0];
  const timeoutMs = options.timeoutMs ?? 25_000;
  const attempts: { model: string; reason: string }[] = [];

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    try {
      const interaction = (await withTimeout(
        ai.interactions.create({
          model,
          input: options.input,
          previous_interaction_id: options.previousInteractionId ?? undefined,
          system_instruction: options.systemInstruction,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: options.jsonSchema,
          },
        }),
        timeoutMs
      )) as unknown as RawInteraction;

      const rawText = extractJsonTextFromInteraction(interaction);
      const cleanJson = stripMarkdownFences(rawText);

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(cleanJson);
      } catch {
        throw new GeminiApiError(
          'Model returned malformed JSON.',
          502,
          'INVALID_MODEL_JSON'
        );
      }

      const validated = options.validator.safeParse(parsedJson);
      if (!validated.success) {
        throw new GeminiApiError(
          `Model output failed schema check: ${validated.error.issues[0]?.message ?? 'invalid format'}`,
          502,
          'SCHEMA_MISMATCH'
        );
      }

      return {
        data: validated.data,
        modelUsed: model,
        primaryModel,
        fellBack: model !== primaryModel,
        interactionId: interaction.id ?? '',
        attempts,
      };
    } catch (error) {
      if (isInteractionExpiredError(error, Boolean(options.previousInteractionId))) {
        throw new GeminiApiError(
          'Previous interview session expired. Starting a fresh session.',
          410,
          'INTERACTION_EXPIRED'
        );
      }

      const decision = shouldFallbackGeminiError(error);
      attempts.push({ model, reason: decision.reason });

      const hasNext = i < models.length - 1;
      if (decision.fallback && hasNext) {
        continue;
      }

      if (decision.reason === 'invalid_api_key') {
        throw new GeminiApiError(
          'GEMINI_API_KEY is invalid. Please check your Google AI Studio key.',
          503,
          'INVALID_API_KEY'
        );
      }
      if (decision.reason === 'rate_limit_or_quota') {
        throw new GeminiApiError(
          'All configured Gemini models are currently rate-limited or out of quota. Please retry shortly.',
          429,
          'RATE_LIMITED'
        );
      }
      if (decision.reason === 'timeout') {
        throw new GeminiApiError(
          'AI request timed out across all fallback models. Try a smaller batch.',
          504,
          'TIMEOUT'
        );
      }
      if (error instanceof GeminiApiError) {
        throw error;
      }
      throw new GeminiApiError(
        getErrorMessage(error) || 'AI request failed.',
        502,
        'GEMINI_ERROR'
      );
    }
  }

  throw new GeminiApiError(
    'No Gemini models succeeded.',
    502,
    'ALL_MODELS_FAILED'
  );
}
