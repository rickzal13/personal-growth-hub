export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export class DeepSeekApiError extends Error {
  status: number;
  code: string;
  retryable: boolean;

  constructor(
    message: string,
    status: number,
    code: string,
    retryable: boolean
  ) {
    super(message);
    this.name = 'DeepSeekApiError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

interface DeepSeekCallOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
  systemInstruction: string;
  userInput: string;
  history?: ChatHistoryMessage[];
  maxTokens: number;
  timeoutMs: number;
  temperature?: number;
}

interface DeepSeekResponseBody {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
    finish_reason?: string | null;
  }>;
  error?: {
    message?: string;
    code?: string;
  };
}

function classifyHttpError(status: number, serverMessage: string): DeepSeekApiError {
  if (status === 402) {
    return new DeepSeekApiError(
      serverMessage || 'DeepSeek balance is insufficient.',
      402,
      'insufficient_balance',
      true
    );
  }
  if (status === 429) {
    return new DeepSeekApiError(
      serverMessage || 'DeepSeek rate limit reached.',
      429,
      'rate_limit',
      true
    );
  }
  if (status === 401) {
    return new DeepSeekApiError(
      serverMessage || 'DeepSeek API key is invalid.',
      401,
      'invalid_api_key',
      true // still allow fallback to Gemini so end-users stay unblocked
    );
  }
  if (status >= 500) {
    return new DeepSeekApiError(
      serverMessage || `DeepSeek server error (${status}).`,
      status,
      `server_${status}`,
      true
    );
  }
  return new DeepSeekApiError(
    serverMessage || `DeepSeek request failed (${status}).`,
    status,
    `http_${status}`,
    true
  );
}

export async function callDeepSeekJson(
  options: DeepSeekCallOptions
): Promise<string> {
  const endpoint = `${options.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs);

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: options.systemInstruction },
  ];

  if (options.history && options.history.length > 0) {
    for (const msg of options.history) {
      if (msg.content.trim()) {
        messages.push({ role: msg.role, content: msg.content });
      }
    }
  }
  messages.push({ role: 'user', content: options.userInput });

  // deepseek-reasoner rejects custom temperature on some versions
  const supportsTemperature = !options.model.includes('reasoner');

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${options.apiKey}`,
      },
      body: JSON.stringify({
        model: options.model,
        messages,
        response_format: { type: 'json_object' },
        max_tokens: options.maxTokens,
        ...(supportsTemperature
          ? { temperature: options.temperature ?? 0.4 }
          : {}),
      }),
      signal: controller.signal,
    });

    let body: DeepSeekResponseBody | null = null;
    try {
      body = (await response.json()) as DeepSeekResponseBody;
    } catch {
      body = null;
    }

    if (!response.ok) {
      const serverMsg = body?.error?.message ?? '';
      throw classifyHttpError(response.status, serverMsg);
    }

    const content = body?.choices?.[0]?.message?.content?.trim() ?? '';
    if (!content) {
      throw new DeepSeekApiError(
        'DeepSeek returned empty JSON content.',
        502,
        'empty_response',
        true
      );
    }

    return content;
  } catch (error) {
    if (error instanceof DeepSeekApiError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new DeepSeekApiError(
        `DeepSeek request timed out after ${options.timeoutMs}ms.`,
        504,
        'timeout',
        true
      );
    }
    throw new DeepSeekApiError(
      error instanceof Error ? error.message : 'DeepSeek network error.',
      502,
      'network_error',
      true
    );
  } finally {
    clearTimeout(timer);
  }
}
