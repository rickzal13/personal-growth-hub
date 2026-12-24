import type { Metadata } from 'next';
import { AdminLoginForm } from '@/components/AdminLoginForm';

export const metadata: Metadata = {
  title: 'Admin Sign In — GrowthOS',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLoginPage() {
  const turnstileSiteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || null;
  return <AdminLoginForm turnstileSiteKey={turnstileSiteKey} />;
}
