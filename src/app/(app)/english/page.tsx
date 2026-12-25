'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Languages,
  Loader2,
  MessageSquare,
  RotateCcw,
} from 'lucide-react';
import { FlashcardDeck } from '@/components/FlashcardDeck';
import { MockInterviewPanel } from '@/components/MockInterviewPanel';
import { ApiError, apiFetch } from '@/lib/apiClient';
import type { LearningItemWithProgress } from '@/lib/types';

function formatCategoryBadge(category: string): string {
  switch (category) {
    case 'english_interview':
      return 'Interview';
    case 'english_vocab':
      return 'Vocabulary';
    default:
      return category;
  }
}

export default function EnglishLabPage() {
  const [tab, setTab] = useState<'flashcards' | 'interview'>('flashcards');
  const [cardView, setCardView] = useState<'due' | 'mastered'>('due');
  const [cards, setCards] = useState<LearningItemWithProgress[]>([]);
  const [masteredCards, setMasteredCards] = useState<
    LearningItemWithProgress[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [resettingId, setResettingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ items: LearningItemWithProgress[] }>(
        '/api/learning?view=due&limit=15&categories=english_vocab,english_interview'
      ),
      apiFetch<{ items: LearningItemWithProgress[] }>(
        '/api/learning?view=mastered&categories=english_vocab,english_interview'
      ),
    ])
      .then(([dueRes, masteredRes]) => {
        if (!active) return;
        setCards(dueRes.items);
        setMasteredCards(masteredRes.items);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to load English flashcards.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleReset(item: LearningItemWithProgress) {
    if (resettingId) return;
    setResettingId(item.id);
    setError(null);
    try {
      const res = await apiFetch<{ progress: LearningItemWithProgress['progress'] }>(
        '/api/learning/review',
        {
          method: 'POST',
          body: JSON.stringify({
            itemId: item.id,
            action: 'reset',
            countInDailyLog: false,
          }),
        }
      );
      setMasteredCards((prev) => prev.filter((c) => c.id !== item.id));
      setCards((prev) => [
        { ...item, progress: res.progress },
        ...prev.filter((c) => c.id !== item.id),
      ]);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to reset card to queue.'
      );
    } finally {
      setResettingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">
          English Lab
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Natural phrasing for senior engineering conversations.
        </p>
      </div>

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#121926] p-1">
        <button
          type="button"
          onClick={() => setTab('flashcards')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition ${
            tab === 'flashcards'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Languages className="h-3.5 w-3.5" />
          Flashcards
        </button>
        <button
          type="button"
          onClick={() => setTab('interview')}
          className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition ${
            tab === 'interview'
              ? 'bg-[#182234] text-slate-100'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
          Mock Interview
        </button>
      </div>

      {error && tab === 'flashcards' && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {tab === 'flashcards' ? (
        loading ? (
          <div className="flex h-52 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#121926]">
            <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
          </div>
        ) : (
          <div className="space-y-3">
            {/* Queue / Mastered sub-switch */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCardView('due')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition ${
                  cardView === 'due'
                    ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
                    : 'border-white/[0.08] bg-[#121926] text-slate-400 hover:text-slate-200'
                }`}
              >
                Due ({cards.length})
              </button>
              <button
                type="button"
                onClick={() => setCardView('mastered')}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition ${
                  cardView === 'mastered'
                    ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-white/[0.08] bg-[#121926] text-slate-400 hover:text-slate-200'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Mastered ({masteredCards.length})
              </button>
            </div>

            {cardView === 'due' ? (
              <FlashcardDeck
                key={`english-due-${cards.map((c) => c.id).join(',')}`}
                initialItems={cards}
                onMastered={(item) => {
                  setCards((prev) => prev.filter((c) => c.id !== item.id));
                  setMasteredCards((prev) => [
                    item,
                    ...prev.filter((c) => c.id !== item.id),
                  ]);
                }}
                emptyTitle="English queue cleared"
                emptyDescription="You finished all due English vocab and interview cards. Great momentum."
              />
            ) : masteredCards.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-8 text-center text-sm text-slate-400">
                No mastered English cards yet. Cards you mark with Next will
                appear here.
              </div>
            ) : (
              <div className="space-y-2.5">
                {masteredCards.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#121926] p-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                          {formatCategoryBadge(item.category)}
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
                      onClick={() => handleReset(item)}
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
            )}
          </div>
        )
      ) : (
        <MockInterviewPanel />
      )}
    </div>
  );
}
