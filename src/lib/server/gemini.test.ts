import { afterEach, describe, expect, it } from 'vitest';
import {
  extractJsonTextFromInteraction,
  getModelChain,
  shouldFallbackGeminiError,
} from './gemini';

describe('gemini helper utilities', () => {
  const origPrimary = process.env.GEMINI_MODEL;
  const origFallbacks = process.env.GEMINI_FALLBACK_MODELS;
  const origLegacy = process.env.GEMINI_FALLBACK_MODEL;

  afterEach(() => {
    if (origPrimary === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = origPrimary;
    if (origFallbacks === undefined) delete process.env.GEMINI_FALLBACK_MODELS;
    else process.env.GEMINI_FALLBACK_MODELS = origFallbacks;
    if (origLegacy === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = origLegacy;
  });

  it('builds default fallback chain starting with gemini-4-carbon', () => {
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODELS;
    delete process.env.GEMINI_FALLBACK_MODEL;
    expect(getModelChain()).toEqual([
      'gemini-4-carbon',
      'gemini-4-hydrogen',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
    ]);
  });

  it('deduplicates custom GEMINI_MODEL and GEMINI_FALLBACK_MODELS', () => {
    process.env.GEMINI_MODEL = 'gemini-4-neon';
    process.env.GEMINI_FALLBACK_MODELS =
      'gemini-4-neon, gemini-4-hydrogen, gemini-3.5-flash-lite';
    expect(getModelChain()).toEqual([
      'gemini-4-neon',
      'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
    ]);
  });

  it('extracts JSON text from the latest model_output step', () => {
    const text = extractJsonTextFromInteraction({
      id: 'int_1',
      steps: [
        { type: 'thought', content: [{ type: 'text', text: 'thinking...' }] },
        { type: 'model_output', content: [{ type: 'text', text: '{"items":[]}' }] },
      ],
    });
    expect(text).toBe('{"items":[]}');
  });

  it('classifies fallback errors correctly', () => {
    const timeout = new Error('timed out');
    timeout.name = 'AbortError';
    expect(shouldFallbackGeminiError(timeout)).toEqual({
      fallback: true,
      reason: 'timeout',
    });

    expect(shouldFallbackGeminiError({ status: 429, message: 'Quota hit' })).toEqual({
      fallback: true,
      reason: 'rate_limit_or_quota',
    });

    expect(
      shouldFallbackGeminiError({
        status: 403,
        message: 'Model is not available on the free tier',
      })
    ).toEqual({
      fallback: true,
      reason: 'model_unavailable',
    });

    expect(
      shouldFallbackGeminiError(new Error('API_KEY_INVALID: bad key'))
    ).toEqual({
      fallback: false,
      reason: 'invalid_api_key',
    });
  });
});
