import crypto from 'node:crypto';
import type { Sql } from 'postgres';

export const MAX_FAILED_ATTEMPTS = 5;
export const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

// Static dummy scrypt hash used to equalize response time on unknown users.
export const DUMMY_SCRYPT_HASH =
  'scrypt:00112233445566778899aabbccddeeff:' + '00'.repeat(64);

export function hashAttemptKey(kind: 'ip' | 'user', value: string): string {
  const normalized = value.trim().toLowerCase() || 'unknown';
  return `${kind}:${crypto.createHash('sha256').update(normalized).digest('hex')}`;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim();
  }
  return 'unknown';
}

export interface LockoutStatus {
  locked: boolean;
  retryAfterSeconds: number;
}

export function evaluateLockout(
  rows: Array<{ locked_until: string | null }>,
  nowMs: number = Date.now()
): LockoutStatus {
  let maxRemainingMs = 0;
  for (const row of rows) {
    if (!row.locked_until) continue;
    const untilMs = new Date(row.locked_until).getTime();
    if (Number.isFinite(untilMs) && untilMs > nowMs) {
      maxRemainingMs = Math.max(maxRemainingMs, untilMs - nowMs);
    }
  }
  if (maxRemainingMs <= 0) {
    return { locked: false, retryAfterSeconds: 0 };
  }
  return {
    locked: true,
    retryAfterSeconds: Math.max(1, Math.ceil(maxRemainingMs / 1000)),
  };
}

export async function checkAdminLoginLockout(
  sql: Sql,
  keys: string[]
): Promise<LockoutStatus> {
  const rows = await sql<{ locked_until: string | null }[]>`
    select locked_until::text as locked_until
    from public.admin_login_attempts
    where attempt_key = any(${keys})
      and locked_until is not null
      and locked_until > now()
  `;
  return evaluateLockout(rows);
}

export async function recordFailedAdminLogin(
  sql: Sql,
  keys: string[]
): Promise<LockoutStatus> {
  const now = new Date();
  const windowCutoff = new Date(now.getTime() - WINDOW_MS).toISOString();
  const lockedUntilIso = new Date(now.getTime() + LOCKOUT_MS).toISOString();

  const updatedRows: Array<{ locked_until: string | null }> = [];

  for (const key of keys) {
    const [row] = await sql<{ failed_count: number; locked_until: string | null }[]>`
      insert into public.admin_login_attempts (
        attempt_key, failed_count, window_started_at, locked_until, updated_at
      )
      values (${key}, 1, now(), null, now())
      on conflict (attempt_key) do update set
        failed_count = case
          when public.admin_login_attempts.window_started_at < ${windowCutoff}::timestamptz then 1
          else public.admin_login_attempts.failed_count + 1
        end,
        window_started_at = case
          when public.admin_login_attempts.window_started_at < ${windowCutoff}::timestamptz then now()
          else public.admin_login_attempts.window_started_at
        end,
        locked_until = case
          when (
            case
              when public.admin_login_attempts.window_started_at < ${windowCutoff}::timestamptz then 1
              else public.admin_login_attempts.failed_count + 1
            end
          ) >= ${MAX_FAILED_ATTEMPTS} then ${lockedUntilIso}::timestamptz
          else null
        end,
        updated_at = now()
      returning failed_count, locked_until::text as locked_until
    `;
    if (row) updatedRows.push(row);
  }

  return evaluateLockout(updatedRows, now.getTime());
}

export async function clearAdminLoginAttempts(
  sql: Sql,
  keys: string[]
): Promise<void> {
  await sql`
    delete from public.admin_login_attempts
    where attempt_key = any(${keys})
  `;
}

export async function verifyTurnstileToken(
  token: string | undefined | null,
  remoteIp: string
): Promise<{ ok: boolean; skipped: boolean; message?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      console.warn(
        'Warning: TURNSTILE_SECRET_KEY is not set in production; CAPTCHA check is disabled.'
      );
    }
    return { ok: true, skipped: true };
  }

  if (!token || typeof token !== 'string' || token.trim().length === 0) {
    return {
      ok: false,
      skipped: false,
      message: 'Please complete the human verification challenge.',
    };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: token.trim(),
    });
    if (remoteIp && remoteIp !== 'unknown') {
      body.set('remoteip', remoteIp);
    }

    const res = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        skipped: false,
        message: 'Unable to verify CAPTCHA right now. Please try again.',
      };
    }

    const data = (await res.json()) as { success?: boolean };
    if (!data.success) {
      return {
        ok: false,
        skipped: false,
        message: 'CAPTCHA verification failed. Please retry.',
      };
    }

    return { ok: true, skipped: false };
  } catch {
    return {
      ok: false,
      skipped: false,
      message: 'CAPTCHA verification service unreachable.',
    };
  }
}
