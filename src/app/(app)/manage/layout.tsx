import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getServerSessionUser, isSuperAdmin } from '@/lib/server/auth';

async function SuperAdminGate({ children }: { children: React.ReactNode }) {
  const user = await getServerSessionUser();
  if (!user) {
    redirect('/login');
  }
  if (!isSuperAdmin(user)) {
    redirect('/');
  }

  return <>{children}</>;
}

function ManageFallback() {
  return (
    <div className="space-y-4">
      <div className="h-16 animate-pulse rounded-2xl bg-[#121926]" />
      <div className="h-12 animate-pulse rounded-xl bg-[#121926]" />
      <div className="h-56 animate-pulse rounded-2xl bg-[#121926]" />
    </div>
  );
}

export default function ManageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<ManageFallback />}>
      <SuperAdminGate>{children}</SuperAdminGate>
    </Suspense>
  );
}
