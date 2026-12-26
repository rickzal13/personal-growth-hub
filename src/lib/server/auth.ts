import crypto from 'node:crypto';
import { cache } from 'react';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import type { AiAccessStatus, AuthUser, UserRole } from '@/lib/types';
import { getDb } from './db';
import { jsonError, requireSameOrigin } from './http';

export const SESSION_COOKIE_NAME = 'growthos_session';
export const PAT_PREFIX = 'gos_';

const SCRYPT_KEYLEN = 64;
const DEFAULT_SESSION_TTL_DAYS = 30;

function getSessionTtlMs(): number {
  const raw = Number(process.env.SESSION_TTL_DAYS);
  const days =
    Number.isFinite(raw) && raw >= 1 && raw <= 365
      ? Math.floor(raw)
      : DEFAULT_SESSION_TTL_DAYS;
  return days * 24 * 60 * 60 * 1000;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function scryptAsync(
  password: string,
  salt: string,
  keylen: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return `scrypt:${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash) {
    return false;
  }

  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (expectedBuf.length !== SCRYPT_KEYLEN) {
    return false;
  }

  const derivedBuf = await scryptAsync(password, salt, SCRYPT_KEYLEN);
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

export function setSessionCookie(res: NextResponse, rawToken: string): void {
  const maxAgeSeconds = Math.floor(getSessionTtlMs() / 1000);
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeSeconds,
    secure: process.env.NODE_ENV === 'production',
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    secure: process.env.NODE_ENV === 'production',
  });
}

export function isSuperAdminEmail(email: string): boolean {
  const configured = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!configured) return false;
  return email.trim().toLowerCase() === configured;
}

export function isSuperAdmin(user: Pick<AuthUser, 'role'>): boolean {
  return user.role === 'super_admin';
}

export function hasAiAccess(
  user: Pick<AuthUser, 'role' | 'ai_access_status'>
): boolean {
  return user.role === 'super_admin' || user.ai_access_status === 'approved';
}

export async function createSession(
  userId: string
): Promise<{ rawToken: string; expiresAt: Date }> {
  const sql = getDb();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + getSessionTtlMs());

  await sql`
    insert into public.sessions (user_id, token_hash, expires_at)
    values (${userId}, ${tokenHash}, ${expiresAt.toISOString()})
  `;

  return { rawToken, expiresAt };
}

export async function deleteSessionByRawToken(rawToken: string): Promise<void> {
  const sql = getDb();
  const tokenHash = hashToken(rawToken);
  await sql`delete from public.sessions where token_hash = ${tokenHash}`;
}

interface RawSessionUserRow {
  id: string;
  username: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  role: string;
  ai_access_status: string;
  created_at: string;
}

function normalizeUser(row: RawSessionUserRow): AuthUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    display_name: row.display_name,
    avatar_url: row.avatar_url,
    role: row.role === 'super_admin' ? ('super_admin' as UserRole) : 'user',
    ai_access_status: (['none', 'pending', 'approved', 'rejected'].includes(
      row.ai_access_status
    )
      ? row.ai_access_status
      : 'none') as AiAccessStatus,
    created_at: row.created_at,
  };
}

export const getServerSessionUser = cache(
  async (): Promise<AuthUser | null> => {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!rawToken) {
      return null;
    }

    const sql = getDb();
    const tokenHash = hashToken(rawToken);
    const rows = await sql<RawSessionUserRow[]>`
      select
        u.id, u.username, u.email, u.display_name, u.avatar_url,
        u.role, u.ai_access_status,
        u.created_at::text as created_at
      from public.sessions s
      join public.users u on u.id = s.user_id
      where s.token_hash = ${tokenHash}
        and s.expires_at > now()
      limit 1
    `;

    return rows[0] ? normalizeUser(rows[0]) : null;
  }
);

export async function requireApiAuth(): Promise<
  { ok: true; user: AuthUser } | { ok: false; response: NextResponse }
> {
  const user = await getServerSessionUser();
  if (!user) {
    return {
      ok: false,
      response: jsonError('Authentication required.', 401, 'UNAUTHORIZED'),
    };
  }
  return { ok: true, user };
}

export async function requireSuperAdmin(): Promise<
  { ok: true; user: AuthUser } | { ok: false; response: NextResponse }
> {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth;

  if (!isSuperAdmin(auth.user)) {
    return {
      ok: false,
      response: jsonError('Super admin access required.', 403, 'FORBIDDEN'),
    };
  }

  return auth;
}

export function ensureAiAccess(user: AuthUser): NextResponse | null {
  if (hasAiAccess(user)) {
    return null;
  }
  const message =
    user.ai_access_status === 'pending'
      ? 'Your AI access request is pending Super Admin approval.'
      : 'AI features require Super Admin approval.';
  return jsonError(message, 403, 'AI_ACCESS_REQUIRED');
}

export function generatePersonalAccessToken(): {
  rawToken: string;
  tokenPrefix: string;
  tokenHash: string;
} {
  const secret = crypto.randomBytes(32).toString('base64url');
  const rawToken = `${PAT_PREFIX}${secret}`;
  return {
    rawToken,
    tokenPrefix: rawToken.slice(0, 12),
    tokenHash: hashToken(rawToken),
  };
}

export function extractBearerPat(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(gos_[A-Za-z0-9_-]{20,})$/);
  return match ? match[1] : null;
}

export async function createPersonalAccessToken(
  userId: string,
  name: string
): Promise<{
  rawToken: string;
  record: {
    id: string;
    name: string;
    token_prefix: string;
    last_used_at: string | null;
    created_at: string;
  };
}> {
  const { rawToken, tokenPrefix, tokenHash } = generatePersonalAccessToken();
  const sql = getDb();
  const [record] = await sql<
    {
      id: string;
      name: string;
      token_prefix: string;
      last_used_at: string | null;
      created_at: string;
    }[]
  >`
    insert into public.personal_access_tokens (user_id, name, token_prefix, token_hash)
    values (${userId}, ${name.trim()}, ${tokenPrefix}, ${tokenHash})
    returning id, name, token_prefix, last_used_at::text as last_used_at, created_at::text as created_at
  `;
  return { rawToken, record };
}

export async function getBearerTokenUser(
  request: Request
): Promise<AuthUser | null> {
  const rawToken = extractBearerPat(request);
  if (!rawToken) return null;

  const sql = getDb();
  const tokenHash = hashToken(rawToken);
  const rows = await sql<(RawSessionUserRow & { pat_id: string })[]>`
    select
      u.id, u.username, u.email, u.display_name, u.avatar_url,
      u.role, u.ai_access_status,
      u.created_at::text as created_at,
      p.id as pat_id
    from public.personal_access_tokens p
    join public.users u on u.id = p.user_id
    where p.token_hash = ${tokenHash}
    limit 1
  `;

  const row = rows[0];
  if (!row) return null;

  // Lightweight best-effort timestamp update
  sql`
    update public.personal_access_tokens
    set last_used_at = now()
    where id = ${row.pat_id}
  `.catch(() => undefined);

  return normalizeUser(row);
}

/**
 * Supports either:
 * 1) Explicit Bearer Personal Access Token (CSRF-safe, used by private Chrome Extension)
 * 2) Browser session cookie (enforces same-origin CSRF check on state-changing methods)
 */
export async function requireApiAuthOrPat(
  request: Request,
  options?: { checkCsrf?: boolean }
): Promise<
  | { ok: true; user: AuthUser; viaPat: boolean }
  | { ok: false; response: NextResponse }
> {
  const hasBearerHeader = Boolean(
    request.headers.get('authorization')?.startsWith('Bearer ')
  );

  if (hasBearerHeader) {
    const patUser = await getBearerTokenUser(request);
    if (!patUser) {
      return {
        ok: false,
        response: jsonError(
          'Invalid or revoked Personal Access Token.',
          401,
          'INVALID_PAT'
        ),
      };
    }
    return { ok: true, user: patUser, viaPat: true };
  }

  if (options?.checkCsrf) {
    const csrfError = requireSameOrigin(request);
    if (csrfError) {
      return { ok: false, response: csrfError };
    }
  }

  const cookieAuth = await requireApiAuth();
  if (!cookieAuth.ok) return cookieAuth;
  return { ok: true, user: cookieAuth.user, viaPat: false };
}
