'use client';

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  Loader2,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';
import type { AiAccessStatus } from '@/lib/types';
import { AiAccessRequestButton } from './AiAccessRequestButton';

export interface GlossaryEntry {
  word: string;
  meaning_id: string;
  part_of_speech: string | null;
  example_en: string | null;
  model_used: string | null;
}

interface LookupResponse {
  entry: GlossaryEntry;
  cached: boolean;
}

interface LookupContextValue {
  enabled: boolean;
  toggleEnabled: () => void;
  lookupWord: (word: string, context?: string) => void;
}

const LookupContext = createContext<LookupContextValue>({
  enabled: false,
  toggleEnabled: () => undefined,
  lookupWord: () => undefined,
});

export function useLookup(): LookupContextValue {
  return useContext(LookupContext);
}

export function LookupProvider({
  initialAiStatus = 'none',
  children,
}: {
  initialAiStatus?: AiAccessStatus;
  children: React.ReactNode;
}) {
  const [enabled, setEnabled] = useState(false);
  const [aiStatus, setAiStatus] = useState<AiAccessStatus>(initialAiStatus);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const cacheRef = useRef<Map<string, GlossaryEntry>>(new Map());

  const [activeWord, setActiveWord] = useState<string | null>(null);
  const [entry, setEntry] = useState<GlossaryEntry | null>(null);
  const [cached, setCached] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [savingCard, setSavingCard] = useState(false);
  const [savedWords, setSavedWords] = useState<Set<string>>(() => new Set());
  const [saveError, setSaveError] = useState<string | null>(null);

  const toggleEnabled = useCallback(() => {
    setEnabled((prev) => !prev);
  }, []);

  const closeSheet = useCallback(() => {
    setActiveWord(null);
    setEntry(null);
    setError(null);
    setSaveError(null);
    setRequiresApproval(false);
  }, []);

  const lookupWord = useCallback(async (rawWord: string, context?: string) => {
    const normalized = rawWord
      .trim()
      .toLowerCase()
      .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
    if (!normalized) return;

    setActiveWord(normalized);
    setError(null);
    setSaveError(null);
    setRequiresApproval(false);

    const localHit = cacheRef.current.get(normalized);
    if (localHit) {
      setEntry(localHit);
      setCached(true);
      setLoading(false);
      return;
    }

    setEntry(null);
    setCached(false);
    setLoading(true);

    try {
      const res = await apiFetch<LookupResponse>('/api/lookup', {
        method: 'POST',
        body: JSON.stringify({
          word: normalized,
          context: context?.slice(0, 380),
        }),
      });
      cacheRef.current.set(normalized, res.entry);
      setEntry(res.entry);
      setCached(res.cached);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'AI_ACCESS_REQUIRED') {
        setRequiresApproval(true);
      } else {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to translate this word right now.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  async function handleSaveToFlashcards() {
    if (!entry || savingCard || savedWords.has(entry.word)) return;
    setSavingCard(true);
    setSaveError(null);

    const posLabel = entry.part_of_speech ? ` (${entry.part_of_speech})` : '';
    const answerLines = [
      `**Indonesian meaning:** ${entry.meaning_id}`,
      entry.example_en ? `\nExample: *"${entry.example_en}"*` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await apiFetch('/api/learning', {
        method: 'POST',
        body: JSON.stringify({
          category: 'english_vocab',
          difficulty: 'medium',
          title: entry.word,
          prompt: `What does **"${entry.word}"**${posLabel} mean in Indonesian?`,
          options: null,
          correct_option_index: null,
          answer: answerLines,
          tags: ['lookup', 'vocab'],
        }),
      });
      setSavedWords((prev) => new Set(prev).add(entry.word));
    } catch (err) {
      setSaveError(
        err instanceof ApiError ? err.message : 'Unable to save flashcard.'
      );
    } finally {
      setSavingCard(false);
    }
  }

  const isSaved = entry ? savedWords.has(entry.word) : false;

  return (
    <LookupContext.Provider value={{ enabled, toggleEnabled, lookupWord }}>
      {children}

      {activeWord && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center"
          onClick={closeSheet}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Definition of ${activeWord}`}
            onClick={(e) => e.stopPropagation()}
            className="pb-safe animate-fade-up w-full max-w-md rounded-t-3xl border border-white/[0.12] bg-[#0F1623] p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight text-slate-100">
                    {entry?.word ?? activeWord}
                  </h2>
                  {entry?.part_of_speech && (
                    <span className="rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-indigo-200">
                      {entry.part_of_speech}
                    </span>
                  )}
                </div>
                {entry && (
                  <p className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
                    {cached ? (
                      <>
                        <Zap className="h-3 w-3 text-emerald-400" />
                        Cached · instant
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3 w-3 text-indigo-400" />
                        {entry.model_used ?? 'AI'} · saved to glossary
                      </>
                    )}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={closeSheet}
                aria-label="Close dictionary"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-slate-400 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loading ? (
              <div className="flex items-center gap-2.5 py-6 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                Translating...
              </div>
            ) : requiresApproval ? (
              <div className="mt-4">
                <p className="mb-3 text-xs leading-relaxed text-slate-400">
                  &ldquo;{activeWord}&rdquo; is not in the shared glossary cache
                  yet. Cached words stay free for everyone, while live AI
                  lookups require approval.
                </p>
                <AiAccessRequestButton
                  status={aiStatus}
                  onStatusChange={setAiStatus}
                  compact
                />
              </div>
            ) : error ? (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {error}
              </div>
            ) : entry ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-2xl border border-amber-400/20 bg-amber-500/[0.07] px-4 py-3">
                  <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-amber-400">
                    Indonesian Meaning
                  </p>
                  <p className="text-base font-medium leading-snug text-slate-100">
                    {entry.meaning_id}
                  </p>
                </div>

                {entry.example_en && (
                  <div>
                    <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                      Example in Context
                    </p>
                    <p className="text-sm italic leading-relaxed text-slate-300">
                      &ldquo;{entry.example_en}&rdquo;
                    </p>
                  </div>
                )}

                {saveError && (
                  <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {saveError}
                  </p>
                )}

                <button
                  type="button"
                  disabled={savingCard || isSaved}
                  onClick={handleSaveToFlashcards}
                  className={`flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-80 ${
                    isSaved
                      ? 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {savingCard ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : isSaved ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Saved to English Flashcards
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="h-4 w-4" />
                      Save to English Flashcards
                    </>
                  )}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </LookupContext.Provider>
  );
}
