import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { runStructuredAi } from './aiProvider';
import * as geminiModule from './gemini';

const testSchema = z.object({
  meaning_id: z.string(),
});

const testJsonSchema = {
  type: 'object',
  properties: { meaning_id: { type: 'string' } },
  required: ['meaning_id'],
};

describe('runStructuredAi dynamic provider routing', () => {
  const origDsKey = process.env.DEEPSEEK_API_KEY;
  const origGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.DEEPSEEK_API_KEY = 'ds-test-key';
    process.env.GEMINI_API_KEY = 'gm-test-key';
    vi.restoreAllMocks();
  });

  afterEach(() => {
    if (origDsKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = origDsKey;
    if (origGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origGeminiKey;
    vi.unstubAllGlobals();
  });

  it('uses DeepSeek first and skips Gemini when DeepSeek succeeds', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '{"meaning_id":"sementara"}' } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const geminiSpy = vi.spyOn(geminiModule, 'runStructuredGemini');

    const res = await runStructuredAi({
      task: 'lookup',
      input: 'ephemeral',
      systemInstruction: 'Translate to Indonesian.',
      jsonSchema: testJsonSchema,
      validator: testSchema,
      configOverride: {
        primaryProvider: 'deepseek',
        deepseekModel: 'deepseek-chat',
        geminiFallbackModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
        timeoutMs: 12000,
      },
    });

    expect(res.providerUsed).toBe('deepseek');
    expect(res.modelUsed).toBe('deepseek-chat');
    expect(res.fellBack).toBe(false);
    expect(res.data.meaning_id).toBe('sementara');
    expect(geminiSpy).not.toHaveBeenCalled();
  });

  it('falls back to Gemini Free when DeepSeek returns 402 Insufficient Balance', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 402,
      json: async () => ({ error: { message: 'Insufficient Balance' } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const geminiSpy = vi
      .spyOn(geminiModule, 'runStructuredGemini')
      .mockResolvedValue({
        data: { meaning_id: 'sementara (fallback)' },
        modelUsed: 'gemini-4-hydrogen',
        primaryModel: 'gemini-4-hydrogen',
        fellBack: false,
        interactionId: 'int_1',
        attempts: [],
      });

    const res = await runStructuredAi({
      task: 'lookup',
      input: 'ephemeral',
      systemInstruction: 'Translate.',
      jsonSchema: testJsonSchema,
      validator: testSchema,
      configOverride: {
        primaryProvider: 'deepseek',
        deepseekModel: 'deepseek-chat',
        geminiFallbackModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
        timeoutMs: 12000,
      },
    });

    expect(geminiSpy).toHaveBeenCalledOnce();
    expect(res.providerUsed).toBe('gemini');
    expect(res.modelUsed).toBe('gemini-4-hydrogen');
    expect(res.fellBack).toBe(true);
    expect(res.attempts[0]).toEqual({
      provider: 'deepseek',
      model: 'deepseek-chat',
      reason: 'insufficient_balance',
    });
  });

  it('falls back to Gemini when DeepSeek returns invalid JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'not valid json!' } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    vi.spyOn(geminiModule, 'runStructuredGemini').mockResolvedValue({
      data: { meaning_id: 'aman' },
      modelUsed: 'gemini-3.5-flash-lite',
      primaryModel: 'gemini-3.5-flash-lite',
      fellBack: false,
      interactionId: 'int_2',
      attempts: [],
    });

    const res = await runStructuredAi({
      task: 'lookup',
      input: 'resilient',
      systemInstruction: 'Translate.',
      jsonSchema: testJsonSchema,
      validator: testSchema,
      configOverride: {
        primaryProvider: 'deepseek',
        deepseekModel: 'deepseek-chat',
        geminiFallbackModels: ['gemini-3.5-flash-lite'],
        timeoutMs: 12000,
      },
    });

    expect(res.providerUsed).toBe('gemini');
    expect(res.fellBack).toBe(true);
    expect(res.attempts[0]?.reason).toBe('invalid_model_json');
  });

  it('skips DeepSeek cleanly when DEEPSEEK_API_KEY is missing', async () => {
    delete process.env.DEEPSEEK_API_KEY;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    vi.spyOn(geminiModule, 'runStructuredGemini').mockResolvedValue({
      data: { meaning_id: 'tangguh' },
      modelUsed: 'gemini-4-hydrogen',
      primaryModel: 'gemini-4-hydrogen',
      fellBack: false,
      interactionId: 'int_3',
      attempts: [],
    });

    const res = await runStructuredAi({
      task: 'lookup',
      input: 'durable',
      systemInstruction: 'Translate.',
      jsonSchema: testJsonSchema,
      validator: testSchema,
      configOverride: {
        primaryProvider: 'deepseek',
        deepseekModel: 'deepseek-chat',
        geminiFallbackModels: ['gemini-4-hydrogen'],
        timeoutMs: 12000,
      },
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.providerUsed).toBe('gemini');
    expect(res.fellBack).toBe(true);
  });
});
