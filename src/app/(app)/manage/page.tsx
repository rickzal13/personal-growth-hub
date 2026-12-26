'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Cpu,
  Database,
  Globe,
  KeyRound,
  Loader2,
  Sparkles,
  Square,
  CheckSquare,
  Trash2,
  Users,
} from 'lucide-react';
import { AdminAiConfigTab } from '@/components/AdminAiConfigTab';
import { AdminTokensTab } from '@/components/AdminTokensTab';
import { AdminUsersTab } from '@/components/AdminUsersTab';
import { MarkdownContent } from '@/components/MarkdownContent';
import { ApiError, apiFetch } from '@/lib/apiClient';
import type { Difficulty, LearningCategory } from '@/lib/types';

interface CandidateItem {
  category: LearningCategory;
  difficulty: Difficulty | null;
  title: string | null;
  prompt: string;
  options: string[] | null;
  correct_option_index: number | null;
  answer: string;
  tags: string[];
}

interface GenerateBatchResponse {
  items: CandidateItem[];
  modelUsed: string;
  primaryModel: string;
  fellBack: boolean;
  attempts: { model: string; reason: string }[];
}

interface MasterRow {
  id: string;
  category: LearningCategory;
  difficulty: Difficulty | null;
  title: string | null;
  tags: string[];
  created_at: string;
}

interface MasterSummaryResponse {
  globalCount: number;
  byCategory: Record<string, number>;
  items: MasterRow[];
}

const CATEGORIES: { value: LearningCategory; label: string }[] = [
  { value: 'code_review', label: 'Code Review (MCQ)' },
  { value: 'dsa', label: 'DSA (MCQ)' },
  { value: 'system_design', label: 'System Design' },
  { value: 'english_interview', label: 'English Interview' },
  { value: 'english_vocab', label: 'English Vocab' },
];

const CATEGORY_SHORT: Record<string, string> = {
  code_review: 'Code Review',
  dsa: 'DSA',
  system_design: 'System Design',
  english_interview: 'Interview',
  english_vocab: 'Vocab',
};

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export default function ManageContentPage() {
  const [adminTab, setAdminTab] = useState<
    'bank' | 'users' | 'models' | 'tokens'
  >('bank');
  const [pendingUsersCount, setPendingUsersCount] = useState(0);
  const [summary, setSummary] = useState<MasterSummaryResponse | null>(null);
  const [listFilter, setListFilter] = useState<LearningCategory | 'all'>('all');
  const [loading, setLoading] = useState(true);

  // Generator controls
  const [category, setCategory] = useState<LearningCategory>('code_review');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [count, setCount] = useState<3 | 5 | 10>(5);
  const [topic, setTopic] = useState('');
  const [generating, setGenerating] = useState(false);

  // Preview candidates
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [selectedIdx, setSelectedIdx] = useState<Set<number>>(() => new Set());
  const [genMeta, setGenMeta] = useState<{
    modelUsed: string;
    primaryModel: string;
    fellBack: boolean;
    attempts: { model: string; reason: string }[];
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  async function refreshMasterList(filter: LearningCategory | 'all' = listFilter) {
    const query = filter !== 'all' ? `?category=${filter}` : '';
    const data = await apiFetch<MasterSummaryResponse>(`/api/admin/content${query}`);
    setSummary(data);
  }

  useEffect(() => {
    let active = true;
    apiFetch<{ pendingCount: number }>('/api/admin/users')
      .then((res) => {
        if (active) setPendingUsersCount(res.pendingCount);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const query = listFilter !== 'all' ? `?category=${listFilter}` : '';
    apiFetch<MasterSummaryResponse>(`/api/admin/content${query}`)
      .then((data) => {
        if (!active) return;
        setSummary(data);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback({
          type: 'error',
          text:
            err instanceof ApiError
              ? err.message
              : 'Unable to load global bank.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [listFilter]);

  async function handleGenerate(event: FormEvent) {
    event.preventDefault();
    setGenerating(true);
    setFeedback(null);
    setCandidates([]);
    setSelectedIdx(new Set());
    setGenMeta(null);

    try {
      const res = await apiFetch<GenerateBatchResponse>('/api/admin/content', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'generate_batch',
          category,
          difficulty,
          count,
          topic: topic.trim() || undefined,
        }),
      });
      setCandidates(res.items);
      setSelectedIdx(new Set(res.items.map((_, idx) => idx)));
      setGenMeta({
        modelUsed: res.modelUsed,
        primaryModel: res.primaryModel,
        fellBack: res.fellBack,
        attempts: res.attempts,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Unable to generate questions right now.',
      });
    } finally {
      setGenerating(false);
    }
  }

  function toggleSelect(index: number) {
    setSelectedIdx((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function handleSaveSelected() {
    const chosen = candidates.filter((_, idx) => selectedIdx.has(idx));
    if (chosen.length === 0) return;

    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ inserted: number; skipped: number }>(
        '/api/admin/content',
        {
          method: 'POST',
          body: JSON.stringify({
            mode: 'save_batch',
            items: chosen,
          }),
        }
      );
      setCandidates([]);
      setSelectedIdx(new Set());
      setGenMeta(null);
      await refreshMasterList(listFilter);
      setFeedback({
        type: 'success',
        text: `Saved to Global Bank: ${res.inserted} inserted, ${res.skipped} skipped as duplicates.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Unable to save selected items.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/content?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      await refreshMasterList(listFilter);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to delete item.',
      });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" />
          Super Admin Console
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">
          {adminTab === 'bank'
            ? 'AI Question Bank'
            : adminTab === 'users'
              ? 'Users & AI Access'
              : adminTab === 'models'
                ? 'AI Models & Fallback'
                : 'Extension Tokens'}
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          {adminTab === 'bank'
            ? 'AI drafts a batch, you review and check what to save for all users.'
            : adminTab === 'users'
              ? 'Approve or revoke live AI access per user.'
              : adminTab === 'models'
                ? 'Switch primary provider and fallback models live without redeploying.'
                : 'Create or revoke Bearer tokens for your private Chrome Extension.'}
        </p>
      </div>

      {/* Console Tab Switch */}
      <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/[0.08] bg-[#121926] p-1">
        <button
          type="button"
          onClick={() => setAdminTab('bank')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition ${
            adminTab === 'bank'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Bank
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('users')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition ${
            adminTab === 'users'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Users
          {pendingUsersCount > 0 && (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none text-slate-950">
              {pendingUsersCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('models')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition ${
            adminTab === 'models'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Cpu className="h-3.5 w-3.5" />
          Models
        </button>
        <button
          type="button"
          onClick={() => setAdminTab('tokens')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg text-[11px] font-medium transition ${
            adminTab === 'tokens'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <KeyRound className="h-3.5 w-3.5" />
          Tokens
        </button>
      </div>

      {adminTab === 'users' ? (
        <AdminUsersTab onPendingCountChange={setPendingUsersCount} />
      ) : adminTab === 'models' ? (
        <AdminAiConfigTab />
      ) : adminTab === 'tokens' ? (
        <AdminTokensTab />
      ) : (
        <>
      {/* Global Count Summary */}
      <div className="flex items-center justify-between rounded-2xl border border-white/[0.08] bg-[#121926] px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-amber-400/20 bg-amber-500/10 text-amber-400">
            <Globe className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs text-slate-400">Global Master Items</p>
            <p className="font-mono text-base font-semibold text-slate-100">
              {summary?.globalCount ?? '—'} items
            </p>
          </div>
        </div>
        <span className="rounded-full border border-white/[0.08] bg-[#0B0F17] px-2.5 py-1 font-mono text-[10px] text-slate-400">
          Always Global
        </span>
      </div>

      {/* AI Generator Form */}
      <form
        onSubmit={handleGenerate}
        className="space-y-3.5 rounded-2xl border border-indigo-400/20 bg-[#121926] p-4"
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as LearningCategory)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2.5 text-base text-slate-100 outline-none focus:border-indigo-400/60"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Difficulty
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2.5 text-base text-slate-100 outline-none focus:border-indigo-400/60"
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-300">
            Batch Size
          </label>
          <div className="grid grid-cols-3 gap-2">
            {([3, 5, 10] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setCount(n)}
                className={`min-h-[40px] rounded-xl border font-mono text-sm font-medium transition active:scale-[0.97] ${
                  count === n
                    ? 'border-indigo-400/45 bg-indigo-500/15 text-indigo-200'
                    : 'border-white/[0.08] bg-[#0B0F17] text-slate-400 hover:text-slate-200'
                }`}
              >
                {n} items
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Focus Topic <span className="text-slate-500">(optional)</span>
          </label>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. Go goroutine leaks, Postgres MVCC, RCA framing"
            className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400/60"
          />
        </div>

        <button
          type="submit"
          disabled={generating}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 text-sm font-semibold text-white transition hover:bg-indigo-400 active:scale-[0.98] disabled:opacity-60"
        >
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating {count} unique items...
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Generate {count} Questions with AI
            </>
          )}
        </button>

        <p className="text-center text-[11px] text-slate-500">
          Existing titles are auto-excluded to prevent duplicates.
        </p>
      </form>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
            feedback.type === 'success'
              ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/25 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.type === 'success' && (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Preview Checklist */}
      {candidates.length > 0 && (
        <section className="animate-fade-up space-y-3 rounded-2xl border border-amber-400/25 bg-[#0F1623] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">
                Review Drafts ({selectedIdx.size}/{candidates.length} selected)
              </h2>
              {genMeta && (
                <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                  {genMeta.fellBack ? (
                    <span className="text-amber-300">
                      Fallback → {genMeta.modelUsed} ({genMeta.primaryModel}{' '}
                      unavailable/timeout)
                    </span>
                  ) : (
                    <span>Model: {genMeta.modelUsed}</span>
                  )}
                </p>
              )}
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setSelectedIdx(new Set(candidates.map((_, idx) => idx)))
                }
                className="rounded-lg border border-white/[0.08] bg-[#182234] px-2.5 py-1 text-[11px] font-medium text-slate-200"
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setSelectedIdx(new Set())}
                className="rounded-lg border border-white/[0.08] bg-[#182234] px-2.5 py-1 text-[11px] font-medium text-slate-400"
              >
                None
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {candidates.map((item, idx) => {
              const checked = selectedIdx.has(idx);
              return (
                <div
                  key={`${item.title ?? 'item'}-${idx}`}
                  className={`rounded-xl border p-3.5 transition ${
                    checked
                      ? 'border-amber-400/35 bg-[#121926]'
                      : 'border-white/[0.06] bg-[#121926]/50 opacity-65'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSelect(idx)}
                    className="mb-2.5 flex w-full items-start gap-2.5 text-left"
                  >
                    <span className="mt-0.5 shrink-0 text-amber-400">
                      {checked ? (
                        <CheckSquare className="h-4 w-4" />
                      ) : (
                        <Square className="h-4 w-4 text-slate-500" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-100">
                        {item.title || `Item ${idx + 1}`}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                        {CATEGORY_SHORT[item.category] ?? item.category} ·{' '}
                        {item.difficulty}
                      </p>
                    </div>
                  </button>

                  <MarkdownContent content={item.prompt} compact />

                  {item.options && (
                    <div className="mt-3 space-y-1.5">
                      {item.options.map((opt, optIdx) => {
                        const isAnswer = item.correct_option_index === optIdx;
                        return (
                          <div
                            key={optIdx}
                            className={`flex items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                              isAnswer
                                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
                                : 'border-white/[0.06] bg-[#0B0F17] text-slate-300'
                            }`}
                          >
                            <span className="font-mono font-semibold">
                              {OPTION_LETTERS[optIdx] ?? optIdx + 1}.
                            </span>
                            <span className="flex-1">{opt}</span>
                            {isAnswer && (
                              <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-3 border-t border-white/[0.08] pt-2.5">
                    <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                      {item.options ? 'Explanation' : 'Ideal Answer'}
                    </p>
                    <MarkdownContent content={item.answer} compact />
                  </div>

                  {item.tags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {item.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={saving || selectedIdx.size === 0}
            onClick={handleSaveSelected}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-50"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving to Global Bank...
              </>
            ) : (
              <>
                <Database className="h-4 w-4" />
                Save Selected ({selectedIdx.size}) to Global Bank
              </>
            )}
          </button>
        </section>
      )}

      {/* Existing Global Bank */}
      <section className="space-y-3 pt-2">
        <h2 className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
          Global Master Bank
        </h2>

        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          <button
            type="button"
            onClick={() => setListFilter('all')}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
              listFilter === 'all'
                ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                : 'border-white/[0.08] bg-[#121926] text-slate-400'
            }`}
          >
            All ({summary?.globalCount ?? 0})
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setListFilter(c.value)}
              className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                listFilter === c.value
                  ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                  : 'border-white/[0.08] bg-[#121926] text-slate-400'
              }`}
            >
              {CATEGORY_SHORT[c.value]} ({summary?.byCategory[c.value] ?? 0})
            </button>
          ))}
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded-2xl bg-[#121926]" />
        ) : !summary || summary.items.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#121926] p-6 text-center text-xs text-slate-400">
            No global items in this category yet.
          </div>
        ) : (
          <div className="space-y-2">
            {summary.items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121926] px-3.5 py-3"
              >
                <div className="min-w-0">
                  <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] text-slate-400">
                    <span className="text-amber-300">
                      {CATEGORY_SHORT[item.category] ?? item.category}
                    </span>
                    {item.difficulty && <span>· {item.difficulty}</span>}
                  </div>
                  <p className="truncate text-sm font-medium text-slate-100">
                    {item.title || '(Untitled item)'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={deletingId === item.id}
                  onClick={() => handleDelete(item.id)}
                  aria-label="Delete global item"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-40"
                >
                  {deletingId === item.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}
