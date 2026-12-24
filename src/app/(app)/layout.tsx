import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { getServerSessionUser } from '@/lib/server/auth';

async function AuthenticatedGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/login');
  }

  return <AppShell user={user}>{children}</AppShell>;
}

function ShellFallback() {
  return (
    <div className="canvas-glow min-h-dvh">
      <div className="pt-safe border-b border-white/[0.06] bg-[#0B0F17]/80">
        <div className="mx-auto flex h-12 max-w-lg items-center justify-between px-4">
          <div className="h-5 w-24 animate-pulse rounded-md bg-white/[0.06]" />
          <div className="h-6 w-20 animate-pulse rounded-full bg-white/[0.06]" />
        </div>
      </div>
      <div className="mx-auto max-w-lg space-y-4 px-4 pt-5">
        <div className="h-24 animate-pulse rounded-2xl bg-[#121926]" />
        <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
        <div className="h-28 animate-pulse rounded-2xl bg-[#121926]" />
      </div>
    </div>
  );
}

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <AuthenticatedGate>{children}</AuthenticatedGate>
    </Suspense>
  );
}
