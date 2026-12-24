'use client';

import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Loader2,
  X,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';
import { formatShortDate } from '@/lib/date';
import type { DailyLog, KnowledgeNote } from '@/lib/types';
import { MarkdownContent } from './MarkdownContent';

interface NotePatchResponse {
  note: KnowledgeNote;
  todayLog: DailyLog;
  countedInDailyLog: boolean;
}

interface NoteDetailDrawerProps {
  note: KnowledgeNote;
  onClose: () => void;
  onUpdated: (note: KnowledgeNote, todayLog?: DailyLog) => void;
}

function parseActionItem(raw: string): { checked: boolean; text: string } {
  if (raw.startsWith('[x] ')) {
    return { checked: true, text: raw.slice(4) };
  }
  if (raw.startsWith('[ ] ')) {
    return { checked: false, text: raw.slice(4) };
  }
  return { checked: false, text: raw };
}

function serializeActionItem(checked: boolean, text: string): string {
  return checked ? `[x] ${text}` : text;
}

export function NoteDetailDrawer({
  note,
  onClose,
  onUpdated,
}: NoteDetailDrawerProps) {
  const [savingRead, setSavingRead] = useState(false);
  const [savingActionIdx, setSavingActionIdx] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleToggleRead() {
    setSavingRead(true);
    setError(null);
    try {
      const res = await apiFetch<NotePatchResponse>('/api/notes', {
        method: 'PATCH',
        body: JSON.stringify({ id: note.id, is_read: !note.is_read }),
      });
      onUpdated(res.note, res.todayLog);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to update note status.'
      );
    } finally {
      setSavingRead(false);
    }
  }

  async function handleToggleAction(index: number) {
    setSavingActionIdx(index);
    setError(null);

    const nextItems = note.action_items.map((item, idx) => {
      if (idx !== index) return item;
      const parsed = parseActionItem(item);
      return serializeActionItem(!parsed.checked, parsed.text);
    });

    try {
      const res = await apiFetch<NotePatchResponse>('/api/notes', {
        method: 'PATCH',
        body: JSON.stringify({ id: note.id, action_items: nextItems }),
      });
      onUpdated(res.note, res.todayLog);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to update action item.'
      );
    } finally {
      setSavingActionIdx(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={note.title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/[0.1] bg-[#0F1623] sm:rounded-3xl"
      >
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 pb-4 pt-5">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-white/[0.08] bg-[#182234] px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300">
                {note.source_type.replace('_', ' ')}
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {formatShortDate(note.created_at)}
              </span>
            </div>
            <h2 className="text-lg font-semibold leading-snug tracking-tight text-slate-100">
              {note.title}
            </h2>
            {note.author_or_ref && (
              <p className="mt-1 text-xs text-slate-400">{note.author_or_ref}</p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close note"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-slate-400 transition hover:text-slate-100 active:scale-[0.95]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <MarkdownContent content={note.summary_md} />

          {note.action_items.length > 0 && (
            <section className="rounded-2xl border border-white/[0.08] bg-[#121926] p-4">
              <h3 className="mb-3 font-mono text-[11px] uppercase tracking-wider text-amber-400">
                Action Items
              </h3>
              <ul className="space-y-2">
                {note.action_items.map((raw, idx) => {
                  const { checked, text } = parseActionItem(raw);
                  const isBusy = savingActionIdx === idx;
                  return (
                    <li key={`${idx}-${text.slice(0, 12)}`}>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleAction(idx)}
                        className="flex w-full items-start gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.03] active:scale-[0.99]"
                      >
                        <span className="mt-0.5 shrink-0">
                          {isBusy ? (
                            <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                          ) : checked ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          ) : (
                            <Circle className="h-4 w-4 text-slate-500" />
                          )}
                        </span>
                        <span
                          className={`text-sm leading-snug ${
                            checked
                              ? 'text-slate-500 line-through'
                              : 'text-slate-200'
                          }`}
                        >
                          {text}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {note.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {note.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-white/[0.05] px-2 py-0.5 font-mono text-[11px] text-slate-400"
                >
                  #{tag}
                </span>
              ))}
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
        </div>

        {/* Bottom Sticky CTA */}
        <div className="pb-safe border-t border-white/[0.08] bg-[#0F1623] px-5 pt-3.5">
          <button
            type="button"
            disabled={savingRead}
            onClick={handleToggleRead}
            className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60 ${
              note.is_read
                ? 'border border-emerald-400/25 bg-emerald-500/12 text-emerald-300'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
          >
            {savingRead ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : note.is_read ? (
              <>
                <Check className="h-4 w-4" />
                Read · Tap to undo
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Mark as Read
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
