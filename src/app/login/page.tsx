'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2, Sparkles } from 'lucide-react';

const OAUTH_ERRORS: Record<string, string> = {
  google_not_configured:
    'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.',
  google_cancelled: 'Google sign-in was cancelled.',
  google_state_expired: 'Sign-in session expired. Please try again.',
  google_state_mismatch: 'Security verification failed. Please try again.',
  google_email_unverified: 'Please use a verified Google email address.',
  google_token_failed: 'Unable to complete Google sign-in. Please retry.',
  google_profile_failed: 'Could not read your Google profile.',
  google_server_error: 'Google sign-in encountered a server error.',
};

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function GoogleLoginContent() {
  const searchParams = useSearchParams();
  const oauthErrorCode = searchParams.get('error');
  const oauthMessage = oauthErrorCode
    ? OAUTH_ERRORS[oauthErrorCode] ?? 'Google sign-in failed. Please try again.'
    : null;

  return (
    <main className="canvas-glow pt-safe pb-safe flex min-h-dvh flex-col items-center justify-center px-5">
      <div className="w-full max-w-sm animate-fade-up">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/25 bg-amber-500/10 text-amber-400 shadow-[0_0_40px_rgba(245,158,11,0.14)]">
            <Sparkles className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            GrowthOS
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            15 minutes a day. Sharp engineering, fluent English.
          </p>
        </div>

        <div className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#121926] p-6">
          <a
            href="/api/auth/google"
            className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 active:scale-[0.98]"
          >
            <GoogleIcon />
            Continue with Google
          </a>

          {oauthMessage && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200"
            >
              {oauthMessage}
            </div>
          )}
        </div>

        <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-500">
          Sign in with Google to study curated cards &amp; quizzes.
          <br />
          Live AI features require Super Admin approval.
        </p>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="canvas-glow flex min-h-dvh items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        </main>
      }
    >
      <GoogleLoginContent />
    </Suspense>
  );
}
