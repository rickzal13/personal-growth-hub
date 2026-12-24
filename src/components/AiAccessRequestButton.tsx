'use client';

import { useState } from 'react';
import { Clock, Loader2, Lock, Send } from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';
import type { AiAccessStatus } from '@/lib/types';

interface AiAccessRequestButtonProps {
  status: AiAccessStatus;
  onStatusChange?: (status: AiAccessStatus) => void;
  compact?: boolean;
}

export function AiAccessRequestButton({
  status,
  onStatusChange,
  compact = false,
}: AiAccessRequestButtonProps) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRequest() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ ai_access_status: AiAccessStatus }>(
        '/api/auth/request-ai',
        { method: 'POST' }
      );
      onStatusChange?.(res.ai_access_status);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Unable to submit request right now.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (status === 'pending') {
    return (
      <div className="inline-flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200">
        <Clock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
        <span>Request pending Super Admin approval</span>
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      <div className="flex items-start gap-2.5 rounded-xl border border-white/[0.08] bg-[#0B0F17] p-3 text-left text-xs text-slate-300">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-400" />
        <span>
          {status === 'rejected'
            ? 'Your previous AI access request was declined. You can request again below.'
            : 'AI features require Super Admin approval to manage token usage.'}
        </span>
      </div>
      {error && (
        <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-200">
          {error}
        </p>
      )}
      <button
        type="button"
        disabled={submitting}
        onClick={handleRequest}
        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 text-sm font-semibold text-white transition hover:bg-indigo-400 active:scale-[0.98] disabled:opacity-60"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Sending request...
          </>
        ) : (
          <>
            <Send className="h-4 w-4" />
            Request AI Access
          </>
        )}
      </button>
    </div>
  );
}
