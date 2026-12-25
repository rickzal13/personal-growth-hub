import { z } from 'zod';
import { getDb, isDatabaseConfigured } from './db';

export type AiProviderName = 'deepseek' | 'gemini';

export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-chat';
export const DEFAULT_DEEPSEEK_BASE_URL = 'https://api.deepseek.com';
export const DEFAULT_GEMINI_FREE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

export const aiConfigSchema = z.object({
  primaryProvider: z.enum(['deepseek', 'gemini']).default('deepseek'),
  deepseekModel: z
    .string()
    .trim()
    .min(1, 'DeepSeek model is required.')
    .max(80)
    .default(DEFAULT_DEEPSEEK_MODEL),
  geminiFallbackModels: z
    .array(z.string().trim().min(1).max(80))
    .min(1, 'Provide at least 1 Gemini model.')
    .max(5)
    .default([...DEFAULT_GEMINI_FREE_MODELS]),
  timeoutMs: z.number().int().min(5000).max(60000).default(20000),
});

export type AiRuntimeConfig = z.infer<typeof aiConfigSchema>;

const AI_CONFIG_SETTING_KEY = 'ai_config';
const CACHE_TTL_MS = 10_000;

let cachedConfig: { value: AiRuntimeConfig; expiresAt: number } | null = null;

export function getEnvDefaultAiConfig(): AiRuntimeConfig {
  const rawPrimary = process.env.AI_PRIMARY_PROVIDER?.trim().toLowerCase();
  const primaryProvider: AiProviderName =
    rawPrimary === 'gemini' ? 'gemini' : 'deepseek';

  const deepseekModel =
    process.env.DEEPSEEK_MODEL?.trim() || DEFAULT_DEEPSEEK_MODEL;

  const envGeminiList = (
    process.env.GEMINI_FREE_FALLBACK_MODELS ||
    process.env.GEMINI_FALLBACK_MODELS ||
    ''
  )
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const geminiFallbackModels =
    envGeminiList.length > 0 ? envGeminiList.slice(0, 5) : [...DEFAULT_GEMINI_FREE_MODELS];

  return {
    primaryProvider,
    deepseekModel,
    geminiFallbackModels,
    timeoutMs: 20_000,
  };
}

export function invalidateAiConfigCache(): void {
  cachedConfig = null;
}

export async function getEffectiveAiConfig(options?: {
  bypassCache?: boolean;
}): Promise<{ config: AiRuntimeConfig; source: 'database' | 'env' }> {
  const now = Date.now();
  if (!options?.bypassCache && cachedConfig && cachedConfig.expiresAt > now) {
    return { config: cachedConfig.value, source: 'database' };
  }

  const fallback = getEnvDefaultAiConfig();

  if (!isDatabaseConfigured()) {
    return { config: fallback, source: 'env' };
  }

  try {
    const sql = getDb();
    const rows = await sql<{ value: unknown }[]>`
      select value
      from public.app_settings
      where key = ${AI_CONFIG_SETTING_KEY}
      limit 1
    `;

    const raw = rows[0]?.value;
    if (!raw) {
      cachedConfig = { value: fallback, expiresAt: now + CACHE_TTL_MS };
      return { config: fallback, source: 'env' };
    }

    const parsed = aiConfigSchema.safeParse(raw);
    if (!parsed.success) {
      return { config: fallback, source: 'env' };
    }

    cachedConfig = { value: parsed.data, expiresAt: now + CACHE_TTL_MS };
    return { config: parsed.data, source: 'database' };
  } catch {
    // Graceful fallback to env if app_settings table is not yet migrated
    return { config: fallback, source: 'env' };
  }
}

export async function saveAiConfig(
  nextConfig: AiRuntimeConfig
): Promise<AiRuntimeConfig> {
  const validated = aiConfigSchema.parse(nextConfig);
  const sql = getDb();

  await sql`
    insert into public.app_settings (key, value, updated_at)
    values (${AI_CONFIG_SETTING_KEY}, ${sql.json(validated)}, now())
    on conflict (key) do update set
      value = excluded.value,
      updated_at = now()
  `;

  cachedConfig = { value: validated, expiresAt: Date.now() + CACHE_TTL_MS };
  return validated;
}

export function getProviderKeyStatus(): {
  hasDeepseekKey: boolean;
  hasGeminiKey: boolean;
} {
  return {
    hasDeepseekKey: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}
