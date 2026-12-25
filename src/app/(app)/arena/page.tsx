'use client';

import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Code2,
  Eye,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { AiAccessRequestButton } from '@/components/AiAccessRequestButton';
import { MarkdownContent } from '@/components/MarkdownContent';
import { useCurrentUser } from '@/components/UserContext';
import { ApiError, apiFetch } from '@/lib/apiClient';
import type {
  DailyLog,
  Difficulty,
  LearningItemWithProgress,
  StudyAction,
} from '@/lib/types';

interface QuizSubmitResponse {
  isCorrect: boolean;
  correctOptionIndex: number;
  explanation: string;
  todayLog: DailyLog;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

export default function ArenaPage() {
  const { canUseAi, aiStatus, setAiStatus } = useCurrentUser();
  const [tab, setTab] = useState<'quiz' | 'system_design' | 'mastered'>('quiz');
  const [quizItems, setQuizItems] = useState<LearningItemWithProgress[]>([]);
  const [masteredQuizItems, setMasteredQuizItems] = useState<
    LearningItemWithProgress[]
  >([]);
  const [designItems, setDesignItems] = useState<LearningItemWithProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Quiz state
  const [requeuedIds, setRequeuedIds] = useState<Set<string>>(() => new Set());
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reviewingAction, setReviewingAction] = useState<StudyAction | null>(
    null
  );
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [result, setResult] = useState<QuizSubmitResponse | null>(null);

  // System Design state
  const [expandedDesignId, setExpandedDesignId] = useState<string | null>(null);
  const [revealedDesignIds, setRevealedDesignIds] = useState<Set<string>>(
    () => new Set()
  );
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  // AI Generate modal state
  const [aiOpen, setAiOpen] = useState(false);
  const [aiCategory, setAiCategory] = useState<
    'code_review' | 'dsa' | 'system_design'
  >('code_review');
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('medium');
  const [aiTopic, setAiTopic] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMeta, setAiMeta] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ items: LearningItemWithProgress[] }>(
        '/api/learning?view=arena&categories=dsa,code_review'
      ),
      apiFetch<{ items: LearningItemWithProgress[] }>(
        '/api/learning?view=mastered&categories=dsa,code_review'
      ),
      apiFetch<{ items: LearningItemWithProgress[] }>(
        '/api/learning?view=arena&categories=system_design'
      ),
    ])
      .then(([quizRes, masteredRes, designRes]) => {
        if (!active) return;
        setQuizItems(quizRes.items);
        setMasteredQuizItems(masteredRes.items);
        setDesignItems(designRes.items);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load Arena items.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentQuiz = quizItems[0] ?? null;

  async function handleSelectOption(idx: number) {
    if (!currentQuiz || result || submitting) return;
    setSelectedIdx(idx);
    setSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch<QuizSubmitResponse>('/api/learning/quiz', {
        method: 'POST',
        body: JSON.stringify({
          itemId: currentQuiz.id,
          selectedIndex: idx,
        }),
      });
      setResult(res);
    } catch (err) {
      setSelectedIdx(null);
      setError(
        err instanceof ApiError ? err.message : 'Unable to submit quiz.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuizAction(action: 'requeue' | 'next') {
    if (!currentQuiz || reviewingAction) return;
    setReviewingAction(action);
    setError(null);

    try {
      const res = await apiFetch<{
        progress: LearningItemWithProgress['progress'];
      }>('/api/learning/review', {
        method: 'POST',
        body: JSON.stringify({
          itemId: currentQuiz.id,
          action,
          countInDailyLog: false,
        }),
      });

      const updatedItem: LearningItemWithProgress = {
        ...currentQuiz,
        progress: res.progress,
      };
      const rest = quizItems.slice(1);

      if (action === 'requeue') {
        setQuizItems([...rest, updatedItem]);
        setRequeuedIds((prev) => new Set(prev).add(currentQuiz.id));
      } else {
        setQuizItems(rest);
        setMasteredQuizItems((prev) => [
          updatedItem,
          ...prev.filter((q) => q.id !== updatedItem.id),
        ]);
        setRequeuedIds((prev) => {
          const next = new Set(prev);
          next.delete(currentQuiz.id);
          return next;
        });
      }

      setSelectedIdx(null);
      setResult(null);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to update quiz progress.'
      );
    } finally {
      setReviewingAction(null);
    }
  }

  async function handleResetQuiz(item: LearningItemWithProgress) {
    if (resettingId) return;
    setResettingId(item.id);
    setError(null);

    try {
      const res = await apiFetch<{
        progress: LearningItemWithProgress['progress'];
      }>('/api/learning/review', {
        method: 'POST',
        body: JSON.stringify({
          itemId: item.id,
          action: 'reset',
          countInDailyLog: false,
        }),
      });

      setMasteredQuizItems((prev) => prev.filter((q) => q.id !== item.id));
      setQuizItems((prev) => [
        { ...item, progress: res.progress },
        ...prev.filter((q) => q.id !== item.id),
      ]);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reset quiz to queue.'
      );
    } finally {
      setResettingId(null);
    }
  }

  async function handleGenerateAi(event: FormEvent) {
    event.preventDefault();
    setAiGenerating(true);
    setAiError(null);
    setAiMeta(null);

    try {
      const res = await apiFetch<{
        item: LearningItemWithProgress;
        modelUsed: string;
        fellBack: boolean;
      }>('/api/ai', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'generate_quiz',
          category: aiCategory,
          difficulty: aiDifficulty,
          topic: aiTopic.trim() || undefined,
        }),
      });

      if (res.item.category === 'system_design') {
        setDesignItems((prev) => [res.item, ...prev]);
        setExpandedDesignId(res.item.id);
        setTab('system_design');
      } else {
        setQuizItems((prev) => [res.item, ...prev]);
        setSelectedIdx(null);
        setResult(null);
        setTab('quiz');
      }

      setAiMeta(
        res.fellBack
          ? `Added via fallback (${res.modelUsed})`
          : `Added via ${res.modelUsed}`
      );
      setAiTopic('');
      setAiOpen(false);
    } catch (err) {
      setAiError(
        err instanceof ApiError
          ? err.message
          : 'Unable to generate question right now.'
      );
    } finally {
      setAiGenerating(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Engineering Arena
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Code reviews, DSA sharpness &amp; system design.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAiOpen(true);
            setAiError(null);
          }}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-indigo-400/30 bg-indigo-500/15 px-3 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 active:scale-[0.97]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          AI Quiz
        </button>
      </div>

      {aiMeta && (
        <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
          {aiMeta}
        </div>
      )}

      {/* Mode Switch */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/[0.08] bg-[#121926] p-1">
        <button
          type="button"
          onClick={() => setTab('quiz')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition ${
            tab === 'quiz'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          Quiz ({quizItems.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('system_design')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition ${
            tab === 'system_design'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Design ({designItems.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('mastered')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition ${
            tab === 'mastered'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Mastered ({masteredQuizItems.length})
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          <div className="h-64 animate-pulse rounded-2xl bg-[#121926]" />
        </div>
      ) : tab === 'quiz' ? (
        currentQuiz && currentQuiz.options ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-5">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200">
                    {currentQuiz.category === 'code_review'
                      ? 'Code Review'
                      : 'DSA'}
                  </span>
                  {currentQuiz.difficulty && (
                    <span className="rounded-full border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      {currentQuiz.difficulty}
                    </span>
                  )}
                  {requeuedIds.has(currentQuiz.id) && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-200">
                      <RotateCcw className="h-3 w-3" />
                      Re-queued
                    </span>
                  )}
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {quizItems.length} left
                </span>
              </div>

              {currentQuiz.title && (
                <h2 className="mb-3 text-base font-semibold tracking-tight text-slate-100">
                  {currentQuiz.title}
                </h2>
              )}

              <MarkdownContent content={currentQuiz.prompt} compact />

              <div className="mt-5 space-y-2.5">
                {currentQuiz.options.map((option, idx) => {
                  const isPicked = selectedIdx === idx;
                  const isCorrectOpt = result?.correctOptionIndex === idx;

                  let optStyle =
                    'border-white/[0.08] bg-[#0B0F17] text-slate-200 hover:border-white/[0.18]';
                  if (result) {
                    if (isCorrectOpt) {
                      optStyle =
                        'border-emerald-400/40 bg-emerald-500/12 text-emerald-100';
                    } else if (isPicked && !result.isCorrect) {
                      optStyle =
                        'border-rose-400/40 bg-rose-500/12 text-rose-100';
                    } else {
                      optStyle =
                        'border-white/[0.05] bg-[#0B0F17]/50 text-slate-500';
                    }
                  }

                  return (
                    <button
                      key={`${currentQuiz.id}-${idx}`}
                      type="button"
                      disabled={Boolean(result) || submitting}
                      onClick={() => handleSelectOption(idx)}
                      className={`flex min-h-[48px] w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition active:scale-[0.99] disabled:cursor-default ${optStyle}`}
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-white/[0.12] font-mono text-[11px] font-semibold">
                        {OPTION_LETTERS[idx] ?? idx + 1}
                      </span>
                      <span className="flex-1 leading-snug">{option}</span>
                      {submitting && isPicked && (
                        <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-amber-400" />
                      )}
                      {result && isCorrectOpt && (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      )}
                      {result && isPicked && !result.isCorrect && (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                      )}
                    </button>
                  );
                })}
              </div>

              {result && (
                <div className="mt-5 animate-fade-up space-y-3 border-t border-white/[0.08] pt-4">
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                      result.isCorrect
                        ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200'
                        : 'border-rose-400/25 bg-rose-500/10 text-rose-200'
                    }`}
                  >
                    {result.isCorrect
                      ? 'Spot on! Logged to today’s sprint.'
                      : 'Not quite — review the explanation below. Logged to today’s sprint.'}
                  </div>
                  <MarkdownContent content={result.explanation} compact />
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={reviewingAction !== null}
                      onClick={() => handleQuizAction('requeue')}
                      className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/15 active:scale-[0.98] disabled:opacity-50"
                    >
                      {reviewingAction === 'requeue' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          <RotateCcw className="h-4 w-4" />
                          Re-queue
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={reviewingAction !== null}
                      onClick={() => handleQuizAction('next')}
                      className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-50"
                    >
                      {reviewingAction === 'next' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <>
                          Next
                          <ChevronRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-8 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-500/10 text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-100">
              Quiz queue cleared
            </h3>
            <p className="mt-1.5 text-sm text-slate-400">
              All available quiz items are mastered. Generate a new AI question
              or reset one from the Mastered tab.
            </p>
          </div>
        )
      ) : tab === 'mastered' ? (
        masteredQuizItems.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-8 text-center text-sm text-slate-400">
            No mastered quiz questions yet. Questions you mark with Next will
            appear here.
          </div>
        ) : (
          <div className="space-y-2.5">
            {masteredQuizItems.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121926] p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-indigo-400/20 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                      {item.category === 'code_review' ? 'Code Review' : 'DSA'}
                    </span>
                    {item.difficulty && (
                      <span className="rounded-full border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                        {item.difficulty}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-sm font-medium text-slate-100">
                    {item.title || item.prompt}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={resettingId === item.id}
                  onClick={() => handleResetQuiz(item)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.1] bg-white/[0.04] px-3 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-50"
                >
                  {resettingId === item.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset to queue
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3">
          {designItems.map((item) => {
            const expanded = expandedDesignId === item.id;
            const revealed = revealedDesignIds.has(item.id);

            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121926]"
              >
                <button
                  type="button"
                  onClick={() => setExpandedDesignId(expanded ? null : item.id)}
                  className="flex w-full items-start justify-between gap-3 p-4 text-left transition hover:bg-white/[0.02]"
                >
                  <div>
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className="rounded-full border border-white/[0.08] bg-[#182234] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-300">
                        {item.difficulty ?? 'case'}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-100">
                      {item.title}
                    </h2>
                  </div>
                  <ChevronRight
                    className={`mt-1 h-4 w-4 shrink-0 text-slate-500 transition-transform ${
                      expanded ? 'rotate-90' : ''
                    }`}
                  />
                </button>

                {expanded && (
                  <div className="space-y-4 border-t border-white/[0.08] px-4 pb-5 pt-4">
                    <MarkdownContent content={item.prompt} compact />

                    <div>
                      <label className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        Your scratchpad
                      </label>
                      <textarea
                        rows={3}
                        value={notesById[item.id] ?? ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        placeholder="Jot down key components, bottlenecks, and trade-offs first..."
                        className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/60"
                      />
                    </div>

                    {revealed ? (
                      <div className="animate-fade-up rounded-xl border border-emerald-400/20 bg-emerald-500/[0.05] p-4">
                        <MarkdownContent content={item.answer} compact />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setRevealedDesignIds((prev) =>
                            new Set(prev).add(item.id)
                          )
                        }
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 text-sm font-medium text-amber-200 transition hover:bg-amber-500/15 active:scale-[0.98]"
                      >
                        <Eye className="h-4 w-4" />
                        Reveal Ideal Solution &amp; Trade-offs
                      </button>
                    )}

                    {item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {item.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-md bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-400"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* AI Quiz Generator Modal */}
      {aiOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
          onClick={() => setAiOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Generate AI Question"
            onClick={(e) => e.stopPropagation()}
            className="pb-safe w-full max-w-lg rounded-t-3xl border border-white/[0.1] bg-[#0F1623] p-5 sm:rounded-3xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Generate New Question (AI)
                </h2>
                <p className="text-xs text-slate-400">
                  Saved directly to your personal Arena bank.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!canUseAi ? (
              <AiAccessRequestButton
                status={aiStatus}
                onStatusChange={setAiStatus}
              />
            ) : (
              <form onSubmit={handleGenerateAi} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Category
                    </label>
                    <select
                      value={aiCategory}
                      onChange={(e) =>
                        setAiCategory(
                          e.target.value as
                            | 'code_review'
                            | 'dsa'
                            | 'system_design'
                        )
                      }
                      className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2.5 text-base text-slate-100 outline-none focus:border-indigo-400/60"
                    >
                      <option value="code_review">Code Review</option>
                      <option value="dsa">DSA</option>
                      <option value="system_design">System Design</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Difficulty
                    </label>
                    <select
                      value={aiDifficulty}
                      onChange={(e) =>
                        setAiDifficulty(e.target.value as Difficulty)
                      }
                      className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2.5 text-base text-slate-100 outline-none focus:border-indigo-400/60"
                    >
                      <option value="easy">Easy</option>
                      <option value="medium">Medium</option>
                      <option value="hard">Hard</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Focus Topic <span className="text-slate-500">(optional)</span>
                  </label>
                  <input
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="e.g. Go context leaks, Postgres MVCC"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400/60"
                  />
                </div>

                {aiError && (
                  <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {aiError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={aiGenerating}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 text-sm font-semibold text-white transition hover:bg-indigo-400 active:scale-[0.98] disabled:opacity-60"
                >
                  {aiGenerating ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Generate Question
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
