'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Cpu,
  Loader2,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';

interface AiConfigPayload {
  primaryProvider: 'deepseek' | 'gemini';
  deepseekModel: string;
  geminiFallbackModels: string[];
  timeoutMs: number;
}

interface AiConfigResponse {
  config: AiConfigPayload;
  source: 'database' | 'env';
  keys: {
    hasDeepseekKey: boolean;
    hasGeminiKey: boolean;
  };
}

const DEEPSEEK_PRESETS = ['deepseek-chat', 'deepseek-reasoner'] as const;

export function AdminAiConfigTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [source, setSource] = useState<'database' | 'env'>('env');
  const [keys, setKeys] = useState({
    hasDeepseekKey: false,
    hasGeminiKey: false,
  });

  const [primaryProvider, setPrimaryProvider] = useState<'deepseek' | 'gemini'>(
    'deepseek'
  );
  const [deepseekModel, setDeepseekModel] = useState('deepseek-chat');
  const [geminiModelsText, setGeminiModelsText] = useState(
    'gemini-4-hydrogen, gemini-3.8-flash, gemini-3.5-flash-lite'
  );
  const [timeoutSec, setTimeoutSec] = useState(20);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<AiConfigResponse>('/api/admin/ai-config')
      .then((res) => {
        if (!active) return;
        setSource(res.source);
        setKeys(res.keys);
        setPrimaryProvider(res.config.primaryProvider);
        setDeepseekModel(res.config.deepseekModel);
        setGeminiModelsText(res.config.geminiFallbackModels.join(', '));
        setTimeoutSec(Math.round(res.config.timeoutMs / 1000));
      })
      .catch((err) => {
        if (!active) return;
        setFeedback({
          type: 'error',
          text:
            err instanceof ApiError
              ? err.message
              : 'Unable to load AI configuration.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);

    const geminiFallbackModels = geminiModelsText
      .split(',')
      .map((m) => m.trim())
      .filter(Boolean)
      .slice(0, 5);

    if (geminiFallbackModels.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Provide at least 1 Gemini model for the fallback chain.',
      });
      setSaving(false);
      return;
    }

    try {
      const res = await apiFetch<AiConfigResponse>('/api/admin/ai-config', {
        method: 'PATCH',
        body: JSON.stringify({
          primaryProvider,
          deepseekModel: deepseekModel.trim(),
          geminiFallbackModels,
          timeoutMs: Math.max(5, Math.min(60, timeoutSec)) * 1000,
        }),
      });
      setSource(res.source);
      setKeys(res.keys);
      setGeminiModelsText(res.config.geminiFallbackModels.join(', '));
      setFeedback({
        type: 'success',
        text: 'AI routing updated live — no redeploy needed.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Unable to save AI configuration.',
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-2xl bg-[#121926]" />
        <div className="h-56 animate-pulse rounded-2xl bg-[#121926]" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      {/* Provider API Key Status */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            DeepSeek Key
          </p>
          <p
            className={`mt-1 inline-flex items-center gap-1.5 text-xs font-semibold ${
              keys.hasDeepseekKey ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {keys.hasDeepseekKey ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5" />
                Missing env
              </>
            )}
          </p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-3.5">
          <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
            Gemini Key
          </p>
          <p
            className={`mt-1 inline-flex items-center gap-1.5 text-xs font-semibold ${
              keys.hasGeminiKey ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {keys.hasGeminiKey ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected
              </>
            ) : (
              <>
                <ShieldAlert className="h-3.5 w-3.5" />
                Missing env
              </>
            )}
          </p>
        </div>
      </div>

      {/* Routing Card */}
      <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121926] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
            <Cpu className="h-4 w-4 text-indigo-400" />
            Runtime Routing
          </div>
          <span className="rounded-full border border-white/[0.08] bg-[#0B0F17] px-2 py-0.5 font-mono text-[10px] text-slate-400">
            source: {source}
          </span>
        </div>

        {/* Primary Provider Switch */}
        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Primary Provider
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setPrimaryProvider('deepseek')}
              className={`min-h-[44px] rounded-xl border text-xs font-semibold transition active:scale-[0.98] ${
                primaryProvider === 'deepseek'
                  ? 'border-indigo-400/45 bg-indigo-500/15 text-indigo-200'
                  : 'border-white/[0.08] bg-[#0B0F17] text-slate-400 hover:text-slate-200'
              }`}
            >
              DeepSeek → Gemini
            </button>
            <button
              type="button"
              onClick={() => setPrimaryProvider('gemini')}
              className={`min-h-[44px] rounded-xl border text-xs font-semibold transition active:scale-[0.98] ${
                primaryProvider === 'gemini'
                  ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
                  : 'border-white/[0.08] bg-[#0B0F17] text-slate-400 hover:text-slate-200'
              }`}
            >
              Gemini → DeepSeek
            </button>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
            Automatically falls back on insufficient balance (402), rate limit
            (429), timeout, 5xx, or invalid JSON.
          </p>
        </div>

        {/* DeepSeek Model */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            DeepSeek Model
          </label>
          <input
            required
            value={deepseekModel}
            onChange={(e) => setDeepseekModel(e.target.value)}
            placeholder="deepseek-chat"
            className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400/60"
          />
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {DEEPSEEK_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDeepseekModel(preset)}
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] transition ${
                  deepseekModel === preset
                    ? 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200'
                    : 'border-white/[0.08] bg-white/[0.03] text-slate-400 hover:text-slate-200'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {/* Gemini Fallback Chain */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Gemini Free Chain (comma-separated)
          </label>
          <input
            required
            value={geminiModelsText}
            onChange={(e) => setGeminiModelsText(e.target.value)}
            placeholder="gemini-4-hydrogen, gemini-3.8-flash, gemini-3.5-flash-lite"
            className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400/60"
          />
        </div>

        {/* Per-provider timeout */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Timeout per Provider (seconds):{' '}
            <span className="font-mono text-amber-300">{timeoutSec}s</span>
          </label>
          <input
            type="range"
            min={5}
            max={45}
            step={1}
            value={timeoutSec}
            onChange={(e) => setTimeoutSec(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>

        {feedback && (
          <div
            role={feedback.type === 'error' ? 'alert' : 'status'}
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              feedback.type === 'success'
                ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/25 bg-rose-500/10 text-rose-200'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Saving...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              Save AI Config
            </>
          )}
        </button>
      </div>
    </form>
  );
}
