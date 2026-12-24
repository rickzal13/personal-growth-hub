'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Loader2,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/apiClient';
import { formatShortDate } from '@/lib/date';
import type { AiAccessStatus, UserRole } from '@/lib/types';

interface AdminUserRow {
  id: string;
  username: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  ai_access_status: AiAccessStatus;
  ai_requested_at: string | null;
  ai_approved_at: string | null;
  created_at: string;
}

interface AdminUsersTabProps {
  onPendingCountChange?: (count: number) => void;
}

export function AdminUsersTab({ onPendingCountChange }: AdminUsersTabProps) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<{ users: AdminUserRow[]; pendingCount: number }>('/api/admin/users')
      .then((res) => {
        if (!active) return;
        setUsers(res.users);
        onPendingCountChange?.(res.pendingCount);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Unable to load users.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onPendingCountChange]);

  async function handleAction(
    userId: string,
    action: 'approve' | 'reject' | 'revoke'
  ) {
    setBusyId(userId);
    setError(null);
    try {
      const res = await apiFetch<{ user: AdminUserRow }>('/api/admin/users', {
        method: 'PATCH',
        body: JSON.stringify({ userId, action }),
      });
      const next = users.map((u) => (u.id === res.user.id ? res.user : u));
      setUsers(next);
      const pendingCount = next.filter(
        (u) => u.ai_access_status === 'pending'
      ).length;
      onPendingCountChange?.(pendingCount);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to update user.'
      );
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-2.5">
        <div className="h-20 animate-pulse rounded-2xl bg-[#121926]" />
        <div className="h-20 animate-pulse rounded-2xl bg-[#121926]" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {users.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#121926] p-8 text-center">
          <Users className="mx-auto mb-2 h-5 w-5 text-slate-500" />
          <p className="text-sm text-slate-400">No users registered yet.</p>
        </div>
      ) : (
        users.map((u) => {
          const isBusy = busyId === u.id;
          const isAdmin = u.role === 'super_admin';

          return (
            <div
              key={u.id}
              className={`rounded-2xl border p-4 ${
                u.ai_access_status === 'pending'
                  ? 'border-amber-400/35 bg-amber-500/[0.05]'
                  : 'border-white/[0.08] bg-[#121926]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-semibold text-slate-100">
                      {u.display_name || `@${u.username}`}
                    </p>
                    {isAdmin && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-200">
                        <ShieldCheck className="h-3 w-3" />
                        Super Admin
                      </span>
                    )}
                    {!isAdmin && u.ai_access_status === 'pending' && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                        <Clock className="h-3 w-3" />
                        Pending AI
                      </span>
                    )}
                    {!isAdmin && u.ai_access_status === 'approved' && (
                      <span className="rounded-full border border-emerald-400/25 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-200">
                        AI Approved
                      </span>
                    )}
                    {!isAdmin && u.ai_access_status === 'rejected' && (
                      <span className="rounded-full border border-rose-400/25 bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-200">
                        Rejected
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                    {u.email}
                  </p>
                  <p className="mt-1 text-[10px] text-slate-500">
                    Joined {formatShortDate(u.created_at)}
                    {u.ai_requested_at && u.ai_access_status === 'pending'
                      ? ` · Requested ${formatShortDate(u.ai_requested_at)}`
                      : ''}
                  </p>
                </div>
              </div>

              {!isAdmin && (
                <div className="mt-3 flex gap-2">
                  {u.ai_access_status !== 'approved' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAction(u.id, 'approve')}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 border border-emerald-400/30 transition hover:bg-emerald-500/25 active:scale-[0.97] disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Approve AI
                        </>
                      )}
                    </button>
                  )}

                  {u.ai_access_status === 'pending' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAction(u.id, 'reject')}
                      className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 active:scale-[0.97] disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  )}

                  {u.ai_access_status === 'approved' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleAction(u.id, 'revoke')}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 active:scale-[0.97] disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        'Revoke AI'
                      )}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
