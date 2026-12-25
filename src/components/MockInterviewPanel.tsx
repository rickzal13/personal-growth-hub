'use client';

import { useState, type FormEvent } from 'react';
import {
  BookmarkPlus,
  CheckCircle2,
  FilePlus2,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';
import { AiAccessRequestButton } from './AiAccessRequestButton';
import { MarkdownContent } from './MarkdownContent';
import { useCurrentUser } from './UserContext';

interface VocabItem {
  term: string;
  meaning: string;
  example: string;
}

interface InterviewFeedback {
  grammarCorrections: string;
  nativeAlternative: string;
  scoreNote: string;
  vocabularyToSave: VocabItem[];
}

interface InterviewApiResponse {
  mode: 'interview';
  interactionId: string;
  nextQuestion: string;
  feedback: InterviewFeedback;
  modelUsed: string;
  fellBack: boolean;
}

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  feedback?: InterviewFeedback;
  modelUsed?: string;
  fellBack?: boolean;
}

const TOPICS = [
  'Incident RCA',
  'System Design Trade-offs',
  'Behavioral Leadership',
] as const;

export function MockInterviewPanel() {
  const { canUseAi, aiStatus, setAiStatus } = useCurrentUser();
  const [topic, setTopic] = useState<string>(TOPICS[0]);
  const [interactionId, setInteractionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [savingVocab, setSavingVocab] = useState<Set<string>>(() => new Set());
  const [savedVocab, setSavedVocab] = useState<Set<string>>(() => new Set());
  const [savingVaultIds, setSavingVaultIds] = useState<Set<string>>(
    () => new Set()
  );
  const [savedVaultIds, setSavedVaultIds] = useState<Set<string>>(
    () => new Set()
  );

  function resetSession(nextTopic?: string) {
    if (nextTopic) setTopic(nextTopic);
    setInteractionId(null);
    setTurns([]);
    setDraft('');
    setError(null);
    setNotice(null);
  }

  async function sendMessage(rawMessage: string) {
    const trimmed = rawMessage.trim();
    if (!trimmed || sending) return;

    setSending(true);
    setError(null);
    setNotice(null);

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setTurns((prev) => [...prev, userTurn]);
    setDraft('');

    try {
      const historyPayload = turns.slice(-14).map((t) => ({
        role: t.role,
        content: t.text.slice(0, 2800),
      }));

      const res = await apiFetch<InterviewApiResponse>('/api/ai', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'interview',
          message: trimmed,
          topic,
          previousInteractionId: interactionId,
          history: historyPayload,
        }),
      });

      setInteractionId(res.interactionId || null);
      setTurns((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.nextQuestion,
          feedback: res.feedback,
          modelUsed: res.modelUsed,
          fellBack: res.fellBack,
        },
      ]);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INTERACTION_EXPIRED') {
        setInteractionId(null);
        setNotice(
          'Your previous session expired (24h retention on Free Tier). Send your answer again to start fresh.'
        );
      } else if (err instanceof ApiError && err.code === 'AI_ACCESS_REQUIRED') {
        setAiStatus(aiStatus === 'pending' ? 'pending' : 'none');
        setError(err.message);
      } else {
        setError(
          err instanceof ApiError
            ? err.message
            : 'Unable to reach AI interviewer right now.'
        );
      }
      setTurns((prev) => prev.filter((t) => t.id !== userTurn.id));
      setDraft(trimmed);
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    sendMessage(draft);
  }

  async function handleSaveVocab(vocab: VocabItem) {
    const key = vocab.term.toLowerCase();
    if (savingVocab.has(key) || savedVocab.has(key)) return;
    setSavingVocab((prev) => new Set(prev).add(key));
    setError(null);

    try {
      await apiFetch('/api/learning', {
        method: 'POST',
        body: JSON.stringify({
          category: 'english_vocab',
          difficulty: 'medium',
          title: vocab.term,
          prompt: `How do you use **"${vocab.term}"** naturally in an engineering discussion?`,
          options: null,
          correct_option_index: null,
          answer: `**Meaning:** ${vocab.meaning}\n\nExample: *"${vocab.example}"*`,
          tags: ['mock-interview', 'vocab'],
        }),
      });
      setSavedVocab((prev) => new Set(prev).add(key));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to save vocabulary.'
      );
    } finally {
      setSavingVocab((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  }

  async function handleSaveFeedbackToVault(turn: ChatTurn) {
    if (!turn.feedback || savingVaultIds.has(turn.id) || savedVaultIds.has(turn.id)) {
      return;
    }
    setSavingVaultIds((prev) => new Set(prev).add(turn.id));
    setError(null);

    const fb = turn.feedback;
    const summaryMd = [
      `## Evaluation`,
      fb.scoreNote,
      '',
      `## Grammar & Word Choice`,
      fb.grammarCorrections,
      '',
      `## Stronger Senior Phrasing`,
      `> "${fb.nativeAlternative}"`,
      '',
      `## Next Prompt`,
      turn.text,
    ].join('\n');

    try {
      await apiFetch('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          title: `Mock Interview — ${topic}`,
          source_type: 'interview_feedback',
          author_or_ref: turn.modelUsed ? `AI Coach (${turn.modelUsed})` : 'AI Coach',
          summary_md: summaryMd,
          action_items: fb.vocabularyToSave.map(
            (v) => `Practice using "${v.term}" in a real meeting`
          ),
          tags: ['mock-interview', 'english'],
        }),
      });
      setSavedVaultIds((prev) => new Set(prev).add(turn.id));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to save feedback to Vault.'
      );
    } finally {
      setSavingVaultIds((prev) => {
        const next = new Set(prev);
        next.delete(turn.id);
        return next;
      });
    }
  }

  if (!canUseAi) {
    return (
      <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121926] p-5">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/25 bg-indigo-500/10 text-indigo-400">
            <Sparkles className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-slate-100">
            Live AI Mock Interview
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-400">
            Practice multi-turn English interviews with instant grammar &amp;
            phrasing feedback.
          </p>
        </div>
        <AiAccessRequestButton status={aiStatus} onStatusChange={setAiStatus} />
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Topic Picker + Reset */}
      <div className="flex items-center gap-2">
        <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto">
          {TOPICS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                if (t !== topic) resetSession(t);
              }}
              className={`min-h-[34px] shrink-0 rounded-full border px-3 text-[11px] font-medium transition ${
                topic === t
                  ? 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200'
                  : 'border-white/[0.08] bg-[#121926] text-slate-400 hover:text-slate-200'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => resetSession()}
            aria-label="Reset session"
            title="Start new session"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#121926] text-slate-400 hover:text-slate-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {notice && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          {notice}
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

      {/* Conversation Area */}
      {turns.length === 0 ? (
        <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121926] p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-400/25 bg-indigo-500/10 text-indigo-400">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Ready for {topic}?
            </h2>
            <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
              Type your own answer below or tap start for an opening question.
              Do not paste real employer logs or secrets.
            </p>
          </div>
          <button
            type="button"
            disabled={sending}
            onClick={() =>
              sendMessage(
                `Start a realistic mock interview about "${topic}". Ask me your first concise question.`
              )
            }
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-indigo-500 px-5 text-sm font-semibold text-white transition hover:bg-indigo-400 active:scale-[0.98] disabled:opacity-60"
          >
            {sending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Starting...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Start Mock Interview
              </>
            )}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {turns.map((turn) =>
            turn.role === 'user' ? (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-[88%] rounded-2xl rounded-tr-sm border border-amber-400/25 bg-amber-500/12 px-4 py-3 text-sm leading-relaxed text-slate-100">
                  {turn.text}
                </div>
              </div>
            ) : (
              <div key={turn.id} className="space-y-2.5">
                {/* Coach Feedback Panel */}
                {turn.feedback && (
                  <div className="space-y-2.5 rounded-2xl border border-indigo-400/20 bg-indigo-500/[0.06] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-indigo-300">
                        Feedback
                        {turn.fellBack && turn.modelUsed
                          ? ` · fallback ${turn.modelUsed}`
                          : turn.modelUsed
                            ? ` · ${turn.modelUsed}`
                            : ''}
                      </span>
                      <button
                        type="button"
                        disabled={
                          savingVaultIds.has(turn.id) ||
                          savedVaultIds.has(turn.id)
                        }
                        onClick={() => handleSaveFeedbackToVault(turn)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
                          savedVaultIds.has(turn.id)
                            ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                            : 'border-white/[0.1] bg-[#0B0F17] text-slate-200 hover:border-indigo-400/40'
                        }`}
                      >
                        {savedVaultIds.has(turn.id) ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" />
                            Saved to Vault
                          </>
                        ) : savingVaultIds.has(turn.id) ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <>
                            <FilePlus2 className="h-3 w-3" />
                            Save to Vault
                          </>
                        )}
                      </button>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-300">
                      {turn.feedback.scoreNote}
                    </p>

                    <div className="rounded-xl border border-white/[0.06] bg-[#0B0F17]/70 p-3 text-xs leading-relaxed text-slate-200">
                      <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-amber-400">
                        Grammar Tweaks
                      </p>
                      <MarkdownContent
                        content={turn.feedback.grammarCorrections}
                        compact
                      />
                    </div>

                    <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-3 text-xs leading-relaxed text-emerald-100">
                      <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-emerald-400">
                        Stronger Senior Phrasing
                      </p>
                      <p>&ldquo;{turn.feedback.nativeAlternative}&rdquo;</p>
                    </div>

                    {turn.feedback.vocabularyToSave.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                          Vocabulary to Save
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {turn.feedback.vocabularyToSave.map((vocab) => {
                            const key = vocab.term.toLowerCase();
                            const saved = savedVocab.has(key);
                            const busy = savingVocab.has(key);
                            return (
                              <button
                                key={key}
                                type="button"
                                disabled={saved || busy}
                                onClick={() => handleSaveVocab(vocab)}
                                title={vocab.meaning}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition active:scale-[0.96] ${
                                  saved
                                    ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                                    : 'border-white/[0.1] bg-[#121926] text-slate-200 hover:border-amber-400/40'
                                }`}
                              >
                                {busy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : saved ? (
                                  <CheckCircle2 className="h-3 w-3" />
                                ) : (
                                  <BookmarkPlus className="h-3 w-3 text-amber-400" />
                                )}
                                {vocab.term}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Next Question Bubble */}
                <div className="max-w-[92%] rounded-2xl rounded-tl-sm border border-white/[0.08] bg-[#121926] px-4 py-3">
                  <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Interviewer
                  </p>
                  <MarkdownContent content={turn.text} compact />
                </div>
              </div>
            )
          )}

          {sending && (
            <div className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#121926] px-4 py-3 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
              Reviewing your phrasing &amp; preparing follow-up...
            </div>
          )}
        </div>
      )}

      {/* Reply Composer */}
      {turns.length > 0 && (
        <form onSubmit={handleSubmit} className="space-y-2 pt-1">
          <textarea
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Write your reply in English..."
            className="w-full rounded-2xl border border-white/[0.1] bg-[#121926] px-4 py-3 text-base text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60"
          />
          <button
            type="submit"
            disabled={sending || !draft.trim()}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 text-sm font-semibold text-white transition hover:bg-indigo-400 active:scale-[0.98] disabled:opacity-50"
          >
            {sending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Send Answer
              </>
            )}
          </button>
        </form>
      )}
    </div>
  );
}
