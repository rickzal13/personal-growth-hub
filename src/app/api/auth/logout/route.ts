import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  clearSessionCookie,
  deleteSessionByRawToken,
  SESSION_COOKIE_NAME,
} from '@/lib/server/auth';
import { jsonError, requireSameOrigin } from '@/lib/server/http';

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      await deleteSessionByRawToken(rawToken);
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });
    clearSessionCookie(response);
    return response;
  } catch (error) {
    console.error('Logout error:', error);
    return jsonError('Unable to sign out right now.', 500, 'INTERNAL_ERROR');
  }
}
