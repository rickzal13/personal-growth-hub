import { NextResponse } from 'next/server';
import type { AuthUser } from '@/lib/types';
import {
  createSession,
  setSessionCookie,
  verifyPassword,
} from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import {
  checkAdminLoginLockout,
  clearAdminLoginAttempts,
  DUMMY_SCRYPT_HASH,
  extractClientIp,
  hashAttemptKey,
  recordFailedAdminLogin,
  verifyTurnstileToken,
} from '@/lib/server/loginSecurity';
import { formatZodError, loginSchema } from '@/lib/server/validation';

interface UserRow extends AuthUser {
  password_hash: string | null;
}

function lockedResponse(retryAfterSeconds: number): NextResponse {
  const mins = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  const res = NextResponse.json(
    {
      error: `Too many failed attempts. Please try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
      code: 'RATE_LIMITED',
      retryAfterSeconds,
    },
    { status: 429 }
  );
  res.headers.set('Retry-After', String(retryAfterSeconds));
  return res;
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = loginSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const { username, password, turnstileToken } = parsed.data;
  const clientIp = extractClientIp(request);
  const attemptKeys = [
    hashAttemptKey('ip', clientIp),
    hashAttemptKey('user', username),
  ];

  try {
    const sql = getDb();

    // 1. Check persistent DB lockout before doing expensive work
    const lockout = await checkAdminLoginLockout(sql, attemptKeys);
    if (lockout.locked) {
      return lockedResponse(lockout.retryAfterSeconds);
    }

    // 2. Verify Cloudflare Turnstile CAPTCHA (enforced whenever TURNSTILE_SECRET_KEY is set)
    const captcha = await verifyTurnstileToken(turnstileToken, clientIp);
    if (!captcha.ok) {
      return jsonError(
        captcha.message ?? 'CAPTCHA verification failed.',
        403,
        'CAPTCHA_FAILED'
      );
    }

    // 3. Lookup user & equalize timing with dummy scrypt hash
    const rows = await sql<UserRow[]>`
      select
        id, username, email, display_name, avatar_url,
        role, ai_access_status, password_hash,
        created_at::text as created_at
      from public.users
      where username = ${username}
      limit 1
    `;

    const row = rows[0];
    if (!row || row.role !== 'super_admin' || !row.password_hash) {
      await verifyPassword(password, DUMMY_SCRYPT_HASH);
      const nextLockout = await recordFailedAdminLogin(sql, attemptKeys);
      if (nextLockout.locked) {
        return lockedResponse(nextLockout.retryAfterSeconds);
      }
      return jsonError(
        'Invalid username or password.',
        401,
        'INVALID_CREDENTIALS'
      );
    }

    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      const nextLockout = await recordFailedAdminLogin(sql, attemptKeys);
      if (nextLockout.locked) {
        return lockedResponse(nextLockout.retryAfterSeconds);
      }
      return jsonError(
        'Invalid username or password.',
        401,
        'INVALID_CREDENTIALS'
      );
    }

    // 4. Success -> reset rate-limit counters and issue HttpOnly session
    await clearAdminLoginAttempts(sql, attemptKeys);

    const { rawToken } = await createSession(row.id);
    const user: AuthUser = {
      id: row.id,
      username: row.username,
      email: row.email,
      display_name: row.display_name,
      avatar_url: row.avatar_url,
      role: row.role,
      ai_access_status: row.ai_access_status,
      created_at: row.created_at,
    };

    const response = NextResponse.json({ user }, { status: 200 });
    setSessionCookie(response, rawToken);
    return response;
  } catch (error) {
    console.error('Login error:', error);
    return jsonError('Unable to sign in right now.', 500, 'INTERNAL_ERROR');
  }
}
