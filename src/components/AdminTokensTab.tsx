'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';
import { formatShortDate } from '@/lib/date';

interface TokenRecord {
  id: string;
  name: string;
  token_prefix: string;
  last_used_at: string | null;
  created_at: string;
}

export function AdminTokensTab() {
  const [tokens, setTokens] = useState<TokenRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ tokens: TokenRecord[] }>('/api/admin/tokens')
      .then((res) => {
        if (!active) return;
        setTokens(res.tokens);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load access tokens.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    setNewRawToken(null);
    setCopied(false);

    try {
      const res = await apiFetch<{ token: TokenRecord; rawToken: string }>(
        '/api/admin/tokens',
        {
          method: 'POST',
          body: JSON.stringify({ name: name.trim() }),
        }
      );
      setTokens((prev) => [res.token, ...prev]);
      setNewRawToken(res.rawToken);
      setName('');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to create token.'
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy() {
    if (!newRawToken) return;
    try {
      await navigator.clipboard.writeText(newRawToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard blocked — please select and copy the token manually.');
    }
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    setError(null);
    try {
      await apiFetch(`/api/admin/tokens?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      setTokens((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to revoke token.'
      );
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={handleCreate}
        className="space-y-3 rounded-2xl border border-white/[0.08] bg-[#121926] p-4"
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            New Extension Token Name
          </label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. MacBook Chrome"
            className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/60"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
        >
          {creating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating...
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" />
              Generate Token
            </>
          )}
        </button>
      </form>

      {/* One-time reveal box */}
      {newRawToken && (
        <div className="animate-fade-up space-y-2.5 rounded-2xl border border-emerald-400/35 bg-emerald-500/[0.08] p-4">
          <p className="text-xs font-semibold text-emerald-200">
            Copy this token now — it will not be shown again!
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 overflow-x-auto rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2 font-mono text-xs text-amber-200">
              {newRawToken}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/20 px-3 text-xs font-semibold text-emerald-100 border border-emerald-400/30 hover:bg-emerald-500/30"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Active tokens list */}
      <section className="space-y-2.5">
        <h2 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
          Active Tokens ({tokens.length})
        </h2>
        {loading ? (
          <div className="h-20 animate-pulse rounded-2xl bg-[#121926]" />
        ) : tokens.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-6 text-center">
            <KeyRound className="mx-auto mb-2 h-5 w-5 text-slate-500" />
            <p className="text-xs text-slate-400">
              No active tokens yet. Generate one above for your Chrome
              Extension.
            </p>
          </div>
        ) : (
          tokens.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121926] px-3.5 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-100">
                  {t.name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                  {t.token_prefix}••••
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">
                  Created {formatShortDate(t.created_at)}
                  {t.last_used_at
                    ? ` · Last used ${formatShortDate(t.last_used_at)}`
                    : ' · Never used'}
                </p>
              </div>
              <button
                type="button"
                disabled={revokingId === t.id}
                onClick={() => handleRevoke(t.id)}
                aria-label="Revoke token"
                title="Revoke token"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-40"
              >
                {revokingId === t.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Trash2 className="h-4 w-4" />
                )}
              </button>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
