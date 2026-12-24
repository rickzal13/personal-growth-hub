'use client';

import { WifiOff, RefreshCw } from 'lucide-react';

export default function OfflinePage() {
  return (
    <main className="canvas-glow flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.08] bg-[#121926] text-amber-400">
        <WifiOff className="h-6 w-6" />
      </div>
      <h1 className="text-xl font-semibold tracking-tight text-slate-100">
        You&apos;re offline
      </h1>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-400">
        Reconnect to Wi-Fi or cellular to sync your daily sprint, flashcards,
        and Knowledge Vault.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/[0.1] bg-[#182234] px-5 text-sm font-medium text-slate-100 transition active:scale-[0.98]"
      >
        <RefreshCw className="h-4 w-4" />
        Try again
      </button>
    </main>
  );
}
