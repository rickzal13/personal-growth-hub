'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  BookOpen,
  Code2,
  Database,
  Languages,
  LogOut,
  Sparkles,
  Sun,
} from 'lucide-react';
import { apiFetch } from '@/lib/apiClient';
import type { AuthUser } from '@/lib/types';
import { LookupProvider, useLookup } from './LookupContext';
import { OfflineBanner } from './OfflineBanner';
import { UserProvider } from './UserContext';

const NAV_ITEMS = [
  { href: '/', label: 'Today', icon: Sun },
  { href: '/english', label: 'English', icon: Languages },
  { href: '/arena', label: 'Arena', icon: Code2 },
  { href: '/vault', label: 'Vault', icon: BookOpen },
] as const;

interface AppShellProps {
  user: AuthUser;
  children: React.ReactNode;
}

export function AppShell({ user, children }: AppShellProps) {
  return (
    <UserProvider initialUser={user}>
      <LookupProvider
        initialAiStatus={
          user.role === 'super_admin' ? 'approved' : user.ai_access_status
        }
      >
        <AppShellInner user={user}>{children}</AppShellInner>
      </LookupProvider>
    </UserProvider>
  );
}

function AppShellInner({ user, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const { enabled: lookupEnabled, toggleEnabled: toggleLookup } = useLookup();

  async function handleLogout() {
    setSigningOut(true);
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network error during logout cleanup
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <div className="canvas-glow min-h-dvh">
      {/* Compact Sticky Header with iOS Notch Safe Area */}
      <header className="pt-safe sticky top-0 z-30 border-b border-white/[0.06] bg-[#0B0F17]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-12 max-w-lg items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-400/25 bg-amber-500/10 text-amber-400">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-slate-100">
              GrowthOS
            </span>
          </Link>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleLookup}
              aria-pressed={lookupEnabled}
              aria-label="Toggle word lookup mode"
              title="Toggle EN -> ID word lookup"
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 font-mono text-[11px] font-semibold transition active:scale-[0.95] ${
                lookupEnabled
                  ? 'border-amber-400/45 bg-amber-500/20 text-amber-200'
                  : 'border-white/[0.08] bg-[#121926] text-slate-400 hover:text-slate-200'
              }`}
            >
              Aa
            </button>
            <span className="hidden rounded-full border border-white/[0.08] bg-[#121926] px-2.5 py-1 font-mono text-[11px] text-slate-400 sm:inline-block">
              @{user.username}
            </span>
            {user.role === 'super_admin' && (
              <Link
                href="/manage"
                aria-label="Admin console"
                title="Admin console"
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-[0.96] ${
                  pathname.startsWith('/manage')
                    ? 'border-amber-400/25 bg-amber-500/12 text-amber-300'
                    : 'border-transparent text-slate-400 hover:border-white/[0.08] hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <Database className="h-4 w-4" />
              </Link>
            )}
            <button
              type="button"
              onClick={handleLogout}
              disabled={signingOut}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-transparent text-slate-400 transition hover:border-white/[0.08] hover:bg-white/[0.04] hover:text-slate-100 active:scale-[0.96] disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="pb-nav-safe mx-auto w-full max-w-lg px-4 pt-4">
        <OfflineBanner />
        {lookupEnabled && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
            <span>Lookup mode on — tap any English word for Indonesian meaning.</span>
            <button
              type="button"
              onClick={toggleLookup}
              className="shrink-0 font-mono text-[10px] font-semibold uppercase text-amber-300 underline"
            >
              Off
            </button>
          </div>
        )}
        <div className="animate-fade-up">{children}</div>
      </main>

      {/* Floating Blurred Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#0B0F17]/85 backdrop-blur-xl"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 gap-1 px-2 pt-1.5">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive =
              href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium transition active:scale-[0.96] ${
                  isActive
                    ? 'bg-amber-500/12 text-amber-300'
                    : 'text-slate-400 hover:bg-white/[0.03] hover:text-slate-200'
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] ${
                    isActive ? 'text-amber-400' : 'text-slate-400'
                  }`}
                />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
