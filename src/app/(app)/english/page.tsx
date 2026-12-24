'use client';

import { useEffect, useState } from 'react';
import { Languages, Loader2, MessageSquare } from 'lucide-react';
import { FlashcardDeck } from '@/components/FlashcardDeck';
import { MockInterviewPanel } from '@/components/MockInterviewPanel';
import { ApiError, apiFetch } from '@/lib/apiClient';
import type { LearningItemWithProgress } from '@/lib/types';

export default function EnglishLabPage() {
  const [tab, setTab] = useState<'flashcards' | 'interview'>('flashcards');
  const [cards, setCards] = useState<LearningItemWithProgress[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ items: LearningItemWithProgress[] }>(
      '/api/learning?view=due&limit=15&categories=english_vocab,english_interview'
    )
      .then((data) => {
        if (!active) return;
        setCards(data.items);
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
          <FlashcardDeck
            initialItems={cards}
            emptyTitle="English queue cleared"
            emptyDescription="You finished all due English vocab and interview cards. Great momentum."
          />
        )
      ) : (
        <MockInterviewPanel />
      )}
    </div>
  );
}
