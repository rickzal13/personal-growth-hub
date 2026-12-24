'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { AiAccessRequestButton } from '@/components/AiAccessRequestButton';
import { NoteDetailDrawer } from '@/components/NoteDetailDrawer';
import { useCurrentUser } from '@/components/UserContext';
import { ApiError, apiFetch } from '@/lib/apiClient';
import { formatShortDate } from '@/lib/date';
import type { KnowledgeNote, NoteSourceType } from '@/lib/types';

const SOURCE_FILTERS: { value: NoteSourceType | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'book', label: 'Book' },
  { value: 'article', label: 'Article' },
  { value: 'interview_feedback', label: 'Interview' },
  { value: 'general', label: 'General' },
];

export default function VaultPage() {
  const { canUseAi, aiStatus, setAiStatus } = useCurrentUser();
  const [notes, setNotes] = useState<KnowledgeNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<NoteSourceType | 'all'>('all');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [selectedNote, setSelectedNote] = useState<KnowledgeNote | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [addTab, setAddTab] = useState<'manual' | 'ai'>('manual');
  const [title, setTitle] = useState('');
  const [sourceType, setSourceType] = useState<NoteSourceType>('book');
  const [authorRef, setAuthorRef] = useState('');
  const [summaryMd, setSummaryMd] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // AI Quick Summary state
  const [aiTitle, setAiTitle] = useState('');
  const [aiSourceType, setAiSourceType] = useState<'book' | 'article' | 'general'>('book');
  const [aiFocus, setAiFocus] = useState('');
  const [aiExcerpt, setAiExcerpt] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (sourceFilter !== 'all') params.set('sourceType', sourceFilter);
    apiFetch<{ notes: KnowledgeNote[] }>(
      `/api/notes${params.toString() ? `?${params.toString()}` : ''}`
    )
      .then((data) => {
        if (!active) return;
        setNotes(data.notes);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load notes.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [sourceFilter]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const note of notes) {
      for (const tag of note.tags) set.add(tag);
    }
    return Array.from(set).sort();
  }, [notes]);

  const visibleNotes = useMemo(() => {
    if (!tagFilter) return notes;
    return notes.filter((note) => note.tags.includes(tagFilter));
  }, [notes, tagFilter]);

  async function handleSaveManual(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError(null);

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 10);

    try {
      const res = await apiFetch<{ note: KnowledgeNote }>('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          title,
          source_type: sourceType,
          author_or_ref: authorRef.trim() || null,
          summary_md: summaryMd,
          tags,
        }),
      });
      setNotes((prev) => [res.note, ...prev]);
      setSelectedNote(res.note);
      setAddOpen(false);
      setTitle('');
      setAuthorRef('');
      setSummaryMd('');
      setTagsInput('');
    } catch (err) {
      setFormError(
        err instanceof ApiError ? err.message : 'Unable to save note.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateAiSummary(event: FormEvent) {
    event.preventDefault();
    setAiGenerating(true);
    setFormError(null);

    try {
      const res = await apiFetch<{
        note: KnowledgeNote;
        modelUsed: string;
        fellBack: boolean;
      }>('/api/ai', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'book_summary',
          title: aiTitle,
          sourceType: aiSourceType,
          focus: aiFocus.trim() || undefined,
          excerpt: aiExcerpt.trim() || undefined,
        }),
      });
      setNotes((prev) => [res.note, ...prev]);
      setSelectedNote(res.note);
      setAddOpen(false);
      setAiTitle('');
      setAiFocus('');
      setAiExcerpt('');
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : 'Unable to generate AI summary right now.'
      );
    } finally {
      setAiGenerating(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Knowledge Vault
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Book summaries, engineering notes &amp; feedback.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAddOpen(true);
            setAddTab('manual');
            setFormError(null);
          }}
          className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 active:scale-[0.97]"
        >
          <Plus className="h-4 w-4" />
          Add Note
        </button>
      </div>

      {/* Source Filters */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5">
        {SOURCE_FILTERS.map((filter) => {
          const active = sourceFilter === filter.value;
          return (
            <button
              key={filter.value}
              type="button"
              onClick={() => {
                setSourceFilter(filter.value);
                setTagFilter(null);
              }}
              className={`min-h-[36px] shrink-0 rounded-full border px-3.5 text-xs font-medium transition active:scale-[0.96] ${
                active
                  ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                  : 'border-white/[0.08] bg-[#121926] text-slate-400 hover:text-slate-200'
              }`}
            >
              {filter.label}
            </button>
          );
        })}
      </div>

      {/* Tag Filter Strip */}
      {allTags.length > 0 && (
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          {tagFilter && (
            <button
              type="button"
              onClick={() => setTagFilter(null)}
              className="shrink-0 rounded-md border border-white/[0.1] bg-white/[0.06] px-2 py-1 font-mono text-[10px] text-slate-300"
            >
              Clear ×
            </button>
          )}
          {allTags.map((tag) => {
            const active = tagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setTagFilter(active ? null : tag)}
                className={`shrink-0 rounded-md border px-2 py-1 font-mono text-[10px] transition ${
                  active
                    ? 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200'
                    : 'border-white/[0.06] bg-white/[0.03] text-slate-400 hover:text-slate-200'
                }`}
              >
                #{tag}
              </button>
            );
          })}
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

      {/* Notes List */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
          <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
        </div>
      ) : visibleNotes.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#182234] text-slate-400">
            <BookOpen className="h-5 w-5" />
          </div>
          <h3 className="text-base font-semibold text-slate-100">
            No notes found
          </h3>
          <p className="mt-1 text-sm text-slate-400">
            Add a manual note or switch filters to see more entries.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleNotes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => setSelectedNote(note)}
              className="w-full rounded-2xl border border-white/[0.08] bg-[#121926] p-4 text-left transition hover:border-white/[0.15] active:scale-[0.99]"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full border border-white/[0.08] bg-[#182234] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300">
                    {note.source_type.replace('_', ' ')}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {formatShortDate(note.created_at)}
                  </span>
                </div>
                {note.is_read && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    Read
                  </span>
                )}
              </div>

              <h2 className="text-base font-semibold leading-snug text-slate-100">
                {note.title}
              </h2>
              {note.author_or_ref && (
                <p className="mt-0.5 text-xs text-slate-400">
                  {note.author_or_ref}
                </p>
              )}

              {note.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {note.tags.slice(0, 4).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-400"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Detail Reader Drawer */}
      {selectedNote && (
        <NoteDetailDrawer
          note={selectedNote}
          onClose={() => setSelectedNote(null)}
          onUpdated={(updated) => {
            setSelectedNote(updated);
            setNotes((prev) =>
              prev.map((n) => (n.id === updated.id ? updated : n))
            );
          }}
        />
      )}

      {/* Add Note Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center"
          onClick={() => setAddOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Add Knowledge Note"
            onClick={(e) => e.stopPropagation()}
            className="pb-safe flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-white/[0.1] bg-[#0F1623] sm:rounded-3xl"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <h2 className="text-base font-semibold text-slate-100">
                Add Note
              </h2>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close modal"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-5 pt-4">
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-[#0B0F17] p-1">
                <button
                  type="button"
                  onClick={() => setAddTab('manual')}
                  className={`min-h-[38px] rounded-lg text-xs font-medium transition ${
                    addTab === 'manual'
                      ? 'bg-[#182234] text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Manual Note
                </button>
                <button
                  type="button"
                  onClick={() => setAddTab('ai')}
                  className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition ${
                    addTab === 'ai'
                      ? 'bg-indigo-500/15 text-indigo-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Summary
                </button>
              </div>
            </div>

            {addTab === 'manual' ? (
              <form
                onSubmit={handleSaveManual}
                className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Title
                  </label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Postgres MVCC Deep Dive"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/60"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Source Type
                    </label>
                    <select
                      value={sourceType}
                      onChange={(e) =>
                        setSourceType(e.target.value as NoteSourceType)
                      }
                      className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2.5 text-base text-slate-100 outline-none focus:border-amber-400/60"
                    >
                      <option value="book">Book</option>
                      <option value="article">Article</option>
                      <option value="interview_feedback">Interview Feedback</option>
                      <option value="general">General</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Author / Ref
                    </label>
                    <input
                      value={authorRef}
                      onChange={(e) => setAuthorRef(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/60"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Summary (Markdown)
                  </label>
                  <textarea
                    required
                    rows={5}
                    value={summaryMd}
                    onChange={(e) => setSummaryMd(e.target.value)}
                    placeholder="Paste highlights or write key takeaways..."
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Tags (comma-separated)
                  </label>
                  <input
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="postgres, architecture"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-amber-400/60"
                  />
                </div>

                {formError && (
                  <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {formError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-500 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 active:scale-[0.98] disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    'Save Note'
                  )}
                </button>
              </form>
            ) : !canUseAi ? (
              <div className="px-5 py-5">
                <AiAccessRequestButton
                  status={aiStatus}
                  onStatusChange={setAiStatus}
                />
              </div>
            ) : (
              <form
                onSubmit={handleGenerateAiSummary}
                className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4"
              >
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Book or Article Title
                  </label>
                  <input
                    required
                    value={aiTitle}
                    onChange={(e) => setAiTitle(e.target.value)}
                    placeholder="e.g. Clean Architecture"
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400/60"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Source Type
                    </label>
                    <select
                      value={aiSourceType}
                      onChange={(e) =>
                        setAiSourceType(
                          e.target.value as 'book' | 'article' | 'general'
                        )
                      }
                      className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3 py-2.5 text-base text-slate-100 outline-none focus:border-indigo-400/60"
                    >
                      <option value="book">Book</option>
                      <option value="article">Article</option>
                      <option value="general">General</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Focus Lens
                    </label>
                    <input
                      value={aiFocus}
                      onChange={(e) => setAiFocus(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400/60"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Paste Excerpt / Highlights{' '}
                    <span className="text-slate-500">(optional)</span>
                  </label>
                  <textarea
                    rows={4}
                    value={aiExcerpt}
                    onChange={(e) => setAiExcerpt(e.target.value)}
                    placeholder="Paste highlights from a book/article so the summary stays grounded and accurate..."
                    className="w-full rounded-xl border border-white/[0.1] bg-[#0B0F17] px-3.5 py-2.5 text-base text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400/60"
                  />
                </div>

                {formError && (
                  <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {formError}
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
                      Summarizing...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" />
                      Generate Summary Note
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
