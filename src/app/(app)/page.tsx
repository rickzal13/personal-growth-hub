'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  Flame,
  Languages,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react';
import { FlashcardDeck } from '@/components/FlashcardDeck';
import { ApiError, apiFetch } from '@/lib/apiClient';
import type {
  DailyLog,
  LearningItemWithProgress,
  SprintSummary,
} from '@/lib/types';

function getGreeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      hour: 'numeric',
      hour12: false,
    }).format(new Date())
  );
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function ProgressRing({ done, total }: { done: number; total: number }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const ratio = Math.min(1, total > 0 ? done / total : 0);
  const dashOffset = circumference * (1 - ratio);
  const complete = done >= total;

  return (
    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
      <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64">
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="5"
        />
        <circle
          cx="32"
          cy="32"
          r={radius}
          fill="none"
          stroke={complete ? '#10B981' : '#F59E0B'}
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-all duration-500 ease-out"
        />
      </svg>
      <span className="absolute font-mono text-sm font-semibold text-slate-100">
        {done}/{total}
      </span>
    </div>
  );
}

export default function TodaySprintPage() {
  const [sprint, setSprint] = useState<SprintSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<LearningItemWithProgress[]>([]);
  const [loadingReview, setLoadingReview] = useState(false);

  const loadSprint = useCallback(async () => {
    try {
      const data = await apiFetch<SprintSummary>('/api/sprint');
      setSprint(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load daily sprint.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<SprintSummary>('/api/sprint')
      .then((data) => {
        if (!active) return;
        setSprint(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load daily sprint.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function openDueReview() {
    setReviewOpen(true);
    setLoadingReview(true);
    try {
      const data = await apiFetch<{ items: LearningItemWithProgress[] }>(
        '/api/learning?view=due&limit=5'
      );
      setReviewItems(data.items);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to load due cards.'
      );
      setReviewOpen(false);
    } finally {
      setLoadingReview(false);
    }
  }

  function handleDailyLogUpdate(todayLog: DailyLog) {
    setSprint((prev) => (prev ? { ...prev, todayLog } : prev));
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
        <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
        <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
        <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
      </div>
    );
  }

  const todayLog = sprint?.todayLog ?? {
    id: null,
    log_date: '',
    srs_done: 0,
    quiz_done: 0,
    reading_done: 0,
    completed_at: null,
  };
  const targets = sprint?.targets ?? { srs: 5, quiz: 1, reading: 1 };

  const srsComplete = todayLog.srs_done >= targets.srs;
  const quizComplete = todayLog.quiz_done >= targets.quiz;
  const readingComplete = todayLog.reading_done >= targets.reading;
  const habitsDone = [srsComplete, quizComplete, readingComplete].filter(
    Boolean
  ).length;
  const allComplete = habitsDone === 3;

  return (
    <div className="space-y-4">
      {/* Hero Summary Card */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#121926] p-5">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              <span className="font-mono">
                {sprint?.streak ?? 0} day streak
              </span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-100">
              {getGreeting()}.
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {allComplete
                ? "Today's sprint is complete. Rest well."
                : 'One calm 15-minute session keeps your edge sharp.'}
            </p>
          </div>
          <ProgressRing done={habitsDone} total={3} />
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Checklist Cards */}
      <section className="space-y-3">
        {/* 1. SRS Review */}
        <button
          type="button"
          onClick={openDueReview}
          className={`w-full rounded-2xl border p-5 text-left transition active:scale-[0.99] ${
            srsComplete
              ? 'border-emerald-400/20 bg-emerald-500/[0.05]'
              : 'border-white/[0.08] bg-[#121926] hover:border-white/[0.14]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                  srsComplete
                    ? 'border-emerald-400/25 bg-emerald-500/15 text-emerald-400'
                    : 'border-amber-400/20 bg-amber-500/10 text-amber-400'
                }`}
              >
                {srsComplete ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <Languages className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  5 min · Spaced Repetition
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-slate-100">
                  Review due cards
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  {sprint?.dueCount ?? 0} cards waiting ·{' '}
                  <span className="font-mono text-slate-300">
                    {Math.min(todayLog.srs_done, targets.srs)}/{targets.srs}
                  </span>{' '}
                  today
                </p>
              </div>
            </div>
            <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-slate-500" />
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                srsComplete ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  (todayLog.srs_done / targets.srs) * 100
                )}%`,
              }}
            />
          </div>
        </button>

        {/* 2. Quick Engineering Quiz */}
        <Link
          href="/arena"
          className={`block rounded-2xl border p-5 transition active:scale-[0.99] ${
            quizComplete
              ? 'border-emerald-400/20 bg-emerald-500/[0.05]'
              : 'border-white/[0.08] bg-[#121926] hover:border-white/[0.14]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                  quizComplete
                    ? 'border-emerald-400/25 bg-emerald-500/15 text-emerald-400'
                    : 'border-indigo-400/20 bg-indigo-500/10 text-indigo-400'
                }`}
              >
                {quizComplete ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <Code2 className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  5 min · Engineering Arena
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-slate-100">
                  Solve 1 quick quiz
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  DSA, Java/Go code review &amp; SQL ·{' '}
                  <span className="font-mono text-slate-300">
                    {Math.min(todayLog.quiz_done, targets.quiz)}/{targets.quiz}
                  </span>{' '}
                  today
                </p>
              </div>
            </div>
            <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-slate-500" />
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                quizComplete ? 'bg-emerald-400' : 'bg-indigo-400'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  (todayLog.quiz_done / targets.quiz) * 100
                )}%`,
              }}
            />
          </div>
        </Link>

        {/* 3. One Reading Summary */}
        <Link
          href="/vault"
          className={`block rounded-2xl border p-5 transition active:scale-[0.99] ${
            readingComplete
              ? 'border-emerald-400/20 bg-emerald-500/[0.05]'
              : 'border-white/[0.08] bg-[#121926] hover:border-white/[0.14]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                  readingComplete
                    ? 'border-emerald-400/25 bg-emerald-500/15 text-emerald-400'
                    : 'border-white/[0.1] bg-white/[0.05] text-slate-300'
                }`}
              >
                {readingComplete ? (
                  <CheckCircle2 className="h-5 w-5" />
                ) : (
                  <BookOpen className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  5 min · Knowledge Vault
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-slate-100">
                  Read 1 summary note
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Books, articles &amp; interview feedback ·{' '}
                  <span className="font-mono text-slate-300">
                    {Math.min(todayLog.reading_done, targets.reading)}/
                    {targets.reading}
                  </span>{' '}
                  today
                </p>
              </div>
            </div>
            <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-slate-500" />
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                readingComplete ? 'bg-emerald-400' : 'bg-slate-300'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  (todayLog.reading_done / targets.reading) * 100
                )}%`,
              }}
            />
          </div>
        </Link>
      </section>

      {allComplete && (
        <section className="animate-fade-up rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] p-4 text-center">
          <p className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-200">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            All 3 daily habits complete — enjoy the rest of your day.
          </p>
        </section>
      )}

      {/* In-Page SRS Review Modal */}
      {reviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
          onClick={() => setReviewOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Daily SRS Review"
            onClick={(e) => e.stopPropagation()}
            className="pb-safe flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/[0.1] bg-[#0B0F17] sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-100">
                  Daily SRS Review
                </h2>
                <p className="text-xs text-slate-400">
                  Up to 5 random cards · Next marks mastered, Re-queue keeps it
                  for later
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setReviewOpen(false);
                  loadSprint();
                }}
                aria-label="Close review"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-slate-400 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto px-5 py-5">
              {loadingReview ? (
                <div className="flex h-48 items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                </div>
              ) : (
                <FlashcardDeck
                  initialItems={reviewItems}
                  onProgress={handleDailyLogUpdate}
                  onComplete={() => loadSprint()}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
