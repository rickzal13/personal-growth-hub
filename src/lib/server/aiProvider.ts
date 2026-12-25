import { z } from 'zod';
import {
  DEFAULT_DEEPSEEK_BASE_URL,
  getEffectiveAiConfig,
  type AiProviderName,
  type AiRuntimeConfig,
} from './aiConfig';
import {
  callDeepSeekJson,
  DeepSeekApiError,
  type ChatHistoryMessage,
} from './deepseek';
import { GeminiApiError, runStructuredGemini } from './gemini';

export type AiTaskKind = 'lookup' | 'interview' | 'quiz' | 'summary' | 'batch';

export interface StructuredAiAttempt {
  provider: AiProviderName;
  model: string;
  reason: string;
}

export interface StructuredAiResult<T> {
  data: T;
  providerUsed: AiProviderName;
  modelUsed: string;
  primaryTarget: string;
  fellBack: boolean;
  interactionId: string;
  attempts: StructuredAiAttempt[];
}

export interface StructuredAiOptions<T> {
  task: AiTaskKind;
  input: string;
  systemInstruction: string;
  jsonSchema: Record<string, unknown>;
  validator: z.ZodType<T>;
  history?: ChatHistoryMessage[];
  previousInteractionId?: string | null;
  timeoutMs?: number;
  configOverride?: AiRuntimeConfig;
}

const MAX_TOKENS_BY_TASK: Record<AiTaskKind, number> = {
  lookup: 800,
  interview: 2200,
  quiz: 2500,
  summary: 3000,
  batch: 6000,
};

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

function buildDeepSeekSystemPrompt(
  systemInstruction: string,
  jsonSchema: Record<string, unknown>
): string {
  return [
    systemInstruction,
    '',
    'CRITICAL OUTPUT RULE:',
    'Respond ONLY with a valid JSON object (no markdown fences, no extra prose) matching this exact JSON Schema:',
    JSON.stringify(jsonSchema),
  ].join('\n');
}

function formatHistoryForGemini(
  history: ChatHistoryMessage[] | undefined,
  currentInput: string
): string {
  if (!history || history.length === 0) {
    return currentInput;
  }
  const transcript = history
    .slice(-14)
    .map((m) => `${m.role === 'user' ? 'Candidate' : 'Interviewer'}: ${m.content}`)
    .join('\n');
  return [
    'Conversation so far:',
    transcript,
    '',
    `Candidate latest reply: ${currentInput}`,
  ].join('\n');
}

function parseAndValidate<T>(rawText: string, validator: z.ZodType<T>): T {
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

  const validated = validator.safeParse(parsedJson);
  if (!validated.success) {
    throw new GeminiApiError(
      `Model output failed schema check: ${validated.error.issues[0]?.message ?? 'invalid format'}`,
      502,
      'SCHEMA_MISMATCH'
    );
  }
  return validated.data;
}

export async function runStructuredAi<T>(
  options: StructuredAiOptions<T>
): Promise<StructuredAiResult<T>> {
  const config =
    options.configOverride ?? (await getEffectiveAiConfig()).config;

  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim() || '';
  const deepseekBaseUrl =
    process.env.DEEPSEEK_BASE_URL?.trim() || DEFAULT_DEEPSEEK_BASE_URL;
  const geminiKey = process.env.GEMINI_API_KEY?.trim() || '';

  if (!deepseekKey && !geminiKey) {
    throw new GeminiApiError(
      'No AI API key configured. Set DEEPSEEK_API_KEY or GEMINI_API_KEY in your environment.',
      503,
      'MISSING_API_KEY'
    );
  }

  const providerOrder: AiProviderName[] =
    config.primaryProvider === 'gemini'
      ? ['gemini', 'deepseek']
      : ['deepseek', 'gemini'];

  const primaryTarget =
    config.primaryProvider === 'deepseek'
      ? config.deepseekModel
      : config.geminiFallbackModels[0] ?? 'gemini-4-hydrogen';

  const attempts: StructuredAiAttempt[] = [];
  const timeoutMs =
    options.timeoutMs ??
    (options.task === 'lookup'
      ? Math.min(config.timeoutMs, 12_000)
      : options.task === 'batch'
        ? Math.max(config.timeoutMs, 28_000)
        : config.timeoutMs);

  for (const provider of providerOrder) {
    if (provider === 'deepseek') {
      if (!deepseekKey) {
        attempts.push({
          provider: 'deepseek',
          model: config.deepseekModel,
          reason: 'missing_api_key',
        });
        continue;
      }

      try {
        const rawJson = await callDeepSeekJson({
          apiKey: deepseekKey,
          baseUrl: deepseekBaseUrl,
          model: config.deepseekModel,
          systemInstruction: buildDeepSeekSystemPrompt(
            options.systemInstruction,
            options.jsonSchema
          ),
          userInput: options.input,
          history: options.history,
          maxTokens: MAX_TOKENS_BY_TASK[options.task],
          timeoutMs,
          temperature: options.task === 'lookup' ? 0.2 : 0.4,
        });

        const data = parseAndValidate(rawJson, options.validator);
        return {
          data,
          providerUsed: 'deepseek',
          modelUsed: config.deepseekModel,
          primaryTarget,
          fellBack: config.primaryProvider !== 'deepseek',
          interactionId: '',
          attempts,
        };
      } catch (error) {
        const reason =
          error instanceof DeepSeekApiError
            ? error.code
            : error instanceof GeminiApiError
              ? error.code.toLowerCase()
              : 'deepseek_error';
        attempts.push({
          provider: 'deepseek',
          model: config.deepseekModel,
          reason,
        });
        continue;
      }
    }

    // provider === 'gemini'
    if (!geminiKey) {
      attempts.push({
        provider: 'gemini',
        model: config.geminiFallbackModels[0] ?? 'gemini',
        reason: 'missing_api_key',
      });
      continue;
    }

    try {
      const geminiInput =
        options.previousInteractionId || !options.history?.length
          ? options.input
          : formatHistoryForGemini(options.history, options.input);

      const res = await runStructuredGemini({
        input: geminiInput,
        systemInstruction: options.systemInstruction,
        jsonSchema: options.jsonSchema,
        validator: options.validator,
        previousInteractionId: options.previousInteractionId ?? null,
        models: config.geminiFallbackModels,
        timeoutMs,
      });

      const mergedAttempts: StructuredAiAttempt[] = [
        ...attempts,
        ...res.attempts.map((a) => ({
          provider: 'gemini' as const,
          model: a.model,
          reason: a.reason,
        })),
      ];

      return {
        data: res.data,
        providerUsed: 'gemini',
        modelUsed: res.modelUsed,
        primaryTarget,
        fellBack:
          config.primaryProvider !== 'gemini' || res.fellBack,
        interactionId: res.interactionId,
        attempts: mergedAttempts,
      };
    } catch (error) {
      // If Gemini is the only configured provider or expired session occurred with no fallback left
      if (
        error instanceof GeminiApiError &&
        error.code === 'INTERACTION_EXPIRED'
      ) {
        throw error;
      }
      attempts.push({
        provider: 'gemini',
        model: config.geminiFallbackModels[0] ?? 'gemini',
        reason:
          error instanceof GeminiApiError
            ? error.code.toLowerCase()
            : 'gemini_error',
      });
      continue;
    }
  }

  throw new GeminiApiError(
    `All configured AI providers failed (${attempts.map((a) => `${a.provider}:${a.reason}`).join(', ')}). Please retry shortly.`,
    502,
    'ALL_PROVIDERS_FAILED'
  );
}
