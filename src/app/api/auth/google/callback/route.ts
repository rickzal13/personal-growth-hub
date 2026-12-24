import type { Sql } from 'postgres';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  createSession,
  isSuperAdminEmail,
  setSessionCookie,
} from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import {
  buildUsernameFromEmail,
  getAppOrigin,
  OAUTH_STATE_COOKIE,
  timingSafeStringEqual,
  type OAuthStatePayload,
} from '@/lib/server/oauth';
import { STARTER_NOTES } from '@/lib/server/starterNotes';

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

function redirectToLoginError(origin: string, code: string): NextResponse {
  const res = NextResponse.redirect(new URL(`/login?error=${code}`, origin));
  res.cookies.set(OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/api/auth/google',
    maxAge: 0,
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}

async function allocateUniqueUsername(
  txSql: Sql,
  base: string
): Promise<string> {
  let candidate = base;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const existing = await txSql<{ id: string }[]>`
      select id from public.users where username = ${candidate} limit 1
    `;
    if (existing.length === 0) {
      return candidate;
    }
    const suffix = String(Math.floor(100 + Math.random() * 900));
    candidate = `${base.slice(0, 28)}-${suffix}`;
  }
  return `${base.slice(0, 20)}-${Date.now().toString(36).slice(-6)}`;
}

export async function GET(request: Request) {
  const origin = getAppOrigin(request);
  const url = new URL(request.url);

  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    return redirectToLoginError(origin, 'google_cancelled');
  }

  const code = url.searchParams.get('code');
  const returnedState = url.searchParams.get('state');
  if (!code || !returnedState) {
    return redirectToLoginError(origin, 'google_invalid_callback');
  }

  const cookieStore = await cookies();
  const rawStateCookie = cookieStore.get(OAUTH_STATE_COOKIE)?.value;
  if (!rawStateCookie) {
    return redirectToLoginError(origin, 'google_state_expired');
  }

  let savedState: OAuthStatePayload;
  try {
    savedState = JSON.parse(rawStateCookie) as OAuthStatePayload;
  } catch {
    return redirectToLoginError(origin, 'google_state_invalid');
  }

  if (
    !savedState.state ||
    !savedState.codeVerifier ||
    !timingSafeStringEqual(savedState.state, returnedState)
  ) {
    return redirectToLoginError(origin, 'google_state_mismatch');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return redirectToLoginError(origin, 'google_not_configured');
  }

  try {
    const redirectUri = `${origin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: savedState.codeVerifier,
      }),
    });

    if (!tokenRes.ok) {
      return redirectToLoginError(origin, 'google_token_failed');
    }

    const tokens = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokens.access_token) {
      return redirectToLoginError(origin, 'google_token_missing');
    }

    const profileRes = await fetch(
      'https://openidconnect.googleapis.com/v1/userinfo',
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      }
    );

    if (!profileRes.ok) {
      return redirectToLoginError(origin, 'google_profile_failed');
    }

    const profile = (await profileRes.json()) as GoogleUserInfo;
    if (!profile.sub || !profile.email || profile.email_verified !== true) {
      return redirectToLoginError(origin, 'google_email_unverified');
    }

    const email = profile.email.trim().toLowerCase();
    const displayName = profile.name?.trim().slice(0, 120) || null;
    const avatarUrl = profile.picture?.trim().slice(0, 500) || null;
    const promoteToAdmin = isSuperAdminEmail(email);

    const sql = getDb();
    const userId = await sql.begin(async (tx) => {
      const txSql = tx as unknown as Sql;

      // 1. Lookup by immutable google_sub first
      const bySub = await txSql<{ id: string }[]>`
        select id from public.users where google_sub = ${profile.sub!} limit 1
      `;
      if (bySub.length > 0) {
        const id = bySub[0].id;
        await txSql`
          update public.users
          set
            display_name = coalesce(${displayName}, display_name),
            avatar_url = coalesce(${avatarUrl}, avatar_url),
            role = case when ${promoteToAdmin} then 'super_admin' else role end,
            ai_access_status = case when ${promoteToAdmin} then 'approved' else ai_access_status end,
            ai_approved_at = case when ${promoteToAdmin} and ai_approved_at is null then now() else ai_approved_at end
          where id = ${id}
        `;
        return id;
      }

      // 2. Link by verified email if account already exists (preserves existing password_hash)
      const byEmail = await txSql<{ id: string }[]>`
        select id from public.users where email = ${email} limit 1
      `;
      if (byEmail.length > 0) {
        const id = byEmail[0].id;
        await txSql`
          update public.users
          set
            google_sub = ${profile.sub!},
            display_name = coalesce(${displayName}, display_name),
            avatar_url = coalesce(${avatarUrl}, avatar_url),
            role = case when ${promoteToAdmin} then 'super_admin' else role end,
            ai_access_status = case when ${promoteToAdmin} then 'approved' else ai_access_status end,
            ai_approved_at = case when ${promoteToAdmin} and ai_approved_at is null then now() else ai_approved_at end
          where id = ${id}
        `;
        return id;
      }

      // 3. New Google user -> allocate username + copy starter Vault notes
      const username = await allocateUniqueUsername(
        txSql,
        buildUsernameFromEmail(email)
      );

      const [created] = await txSql<{ id: string }[]>`
        insert into public.users (
          username, email, password_hash, google_sub,
          display_name, avatar_url, role, ai_access_status, ai_approved_at
        )
        values (
          ${username},
          ${email},
          null,
          ${profile.sub!},
          ${displayName},
          ${avatarUrl},
          ${promoteToAdmin ? 'super_admin' : 'user'},
          ${promoteToAdmin ? 'approved' : 'none'},
          ${promoteToAdmin ? txSql`now()` : null}
        )
        returning id
      `;

      for (const note of STARTER_NOTES) {
        await txSql`
          insert into public.knowledge_notes (
            user_id, title, source_type, author_or_ref,
            summary_md, action_items, is_read, tags
          )
          values (
            ${created.id},
            ${note.title},
            ${note.source_type},
            ${note.author_or_ref},
            ${note.summary_md},
            ${txSql.json(note.action_items)},
            false,
            ${note.tags}
          )
        `;
      }

      return created.id;
    });

    const { rawToken } = await createSession(userId);
    const response = NextResponse.redirect(new URL('/', origin));
    response.cookies.set(OAUTH_STATE_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/auth/google',
      maxAge: 0,
      secure: process.env.NODE_ENV === 'production',
    });
    setSessionCookie(response, rawToken);
    return response;
  } catch (error) {
    console.error('Google OAuth callback error:', error);
    return redirectToLoginError(origin, 'google_server_error');
  }
}
