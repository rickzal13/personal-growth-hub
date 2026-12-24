'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';
import { previewIntervalLabel } from '@/lib/srs';
import type {
  DailyLog,
  LearningItemWithProgress,
  SrsRating,
  StudyProgress,
} from '@/lib/types';
import { MarkdownContent } from './MarkdownContent';

interface ReviewApiResponse {
  progress: StudyProgress;
  todayLog: DailyLog;
  countedInDailyLog: boolean;
  requeued: boolean;
}

interface FlashcardDeckProps {
  initialItems: LearningItemWithProgress[];
  onProgress?: (todayLog: DailyLog) => void;
  onComplete?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
}

const RATING_BUTTONS: {
  rating: SrsRating;
  label: string;
  style: string;
}[] = [
  {
    rating: 'forgot',
    label: 'Again',
    style:
      'border-rose-500/25 bg-rose-500/10 text-rose-200 hover:bg-rose-500/15',
  },
  {
    rating: 'hard',
    label: 'Hard',
    style:
      'border-amber-500/25 bg-amber-500/10 text-amber-200 hover:bg-amber-500/15',
  },
  {
    rating: 'good',
    label: 'Good',
    style:
      'border-emerald-500/25 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/15',
  },
  {
    rating: 'easy',
    label: 'Easy',
    style:
      'border-indigo-500/25 bg-indigo-500/10 text-indigo-200 hover:bg-indigo-500/15',
  },
];

function formatCategoryBadge(category: string): string {
  switch (category) {
    case 'english_interview':
      return 'Interview';
    case 'english_vocab':
      return 'Vocabulary';
    case 'system_design':
      return 'System Design';
    case 'code_review':
      return 'Code Review';
    case 'dsa':
      return 'DSA';
    default:
      return category;
  }
}

export function FlashcardDeck({
  initialItems,
  onProgress,
  onComplete,
  emptyTitle = 'All caught up',
  emptyDescription = 'No flashcards are due right now. Great work staying consistent.',
}: FlashcardDeckProps) {
  const [queue, setQueue] = useState<LearningItemWithProgress[]>(initialItems);
  const [requeuedIds, setRequeuedIds] = useState<Set<string>>(() => new Set());
  const [completedCount, setCompletedCount] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const current = queue[0] ?? null;

  async function handleRate(rating: SrsRating) {
    if (!current || submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await apiFetch<ReviewApiResponse>('/api/learning/review', {
        method: 'POST',
        body: JSON.stringify({ itemId: current.id, rating }),
      });

      onProgress?.(res.todayLog);

      const updatedCard: LearningItemWithProgress = {
        ...current,
        progress: res.progress,
      };

      const rest = queue.slice(1);
      if (rating === 'forgot') {
        setQueue([...rest, updatedCard]);
        setRequeuedIds((prev) => new Set(prev).add(current.id));
      } else {
        setQueue(rest);
        setCompletedCount((prev) => prev + 1);
        setRequeuedIds((prev) => {
          const next = new Set(prev);
          next.delete(current.id);
          return next;
        });
        if (rest.length === 0) {
          onComplete?.();
        }
      }

      setRevealed(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to save review.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (initialItems.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/20 bg-emerald-500/10 text-emerald-400">
          <CheckCircle2 className="h-5 w-5" />
        </div>
        <h3 className="text-base font-semibold text-slate-100">{emptyTitle}</h3>
        <p className="mt-1.5 text-sm text-slate-400">{emptyDescription}</p>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="animate-fade-up rounded-2xl border border-emerald-400/20 bg-[#121926] p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/15 text-emerald-400">
          <Sparkles className="h-5 w-5" />
        </div>
        <h3 className="text-base font-semibold text-slate-100">
          Session complete
        </h3>
        <p className="mt-1.5 text-sm text-slate-400">
          You reviewed {completedCount}{' '}
          {completedCount === 1 ? 'card' : 'cards'} today. Every repetition
          compounds.
        </p>
      </div>
    );
  }

  const totalUnique = initialItems.length;
  const pct = Math.min(100, Math.round((completedCount / totalUnique) * 100));
  const isRequeued = requeuedIds.has(current.id);

  return (
    <div className="space-y-4">
      {/* Compact Session Progress */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-mono">
            {completedCount} / {totalUnique} done
          </span>
          <span>{queue.length} remaining</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-amber-400 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Card Surface */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-white/[0.08] bg-[#182234] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
            {formatCategoryBadge(current.category)}
          </span>
          {current.difficulty && (
            <span className="rounded-full border border-white/[0.06] bg-white/[0.03] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-slate-400">
              {current.difficulty}
            </span>
          )}
          {isRequeued && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-200">
              <RotateCcw className="h-3 w-3" />
              Re-queued
            </span>
          )}
        </div>

        {current.title && (
          <h3 className="mb-2.5 text-base font-semibold tracking-tight text-slate-100">
            {current.title}
          </h3>
        )}

        <MarkdownContent content={current.prompt} compact />

        {revealed ? (
          <div className="mt-5 animate-fade-up border-t border-white/[0.08] pt-4">
            <p className="mb-2 font-mono text-[11px] uppercase tracking-wider text-emerald-400">
              Ideal Answer
            </p>
            <MarkdownContent content={current.answer} compact />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="mt-6 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 text-sm font-medium text-amber-200 transition hover:bg-amber-500/15 active:scale-[0.98]"
          >
            <Eye className="h-4 w-4" />
            Reveal answer
          </button>
        )}

        {current.tags.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {current.tags.map((tag) => (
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

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Rating Controls */}
      {revealed && (
        <div className="grid grid-cols-4 gap-2 animate-fade-up">
          {RATING_BUTTONS.map(({ rating, label, style }) => (
            <button
              key={rating}
              type="button"
              disabled={submitting}
              onClick={() => handleRate(rating)}
              className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border px-1.5 py-2 text-center transition active:scale-[0.96] disabled:opacity-50 ${style}`}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <span className="text-xs font-semibold">{label}</span>
                  <span className="mt-0.5 font-mono text-[10px] opacity-80">
                    {previewIntervalLabel(rating, current.progress)}
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
