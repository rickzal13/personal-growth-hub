import { NextResponse } from 'next/server';
import {
  createOAuthState,
  createPkcePair,
  getAppOrigin,
  OAUTH_STATE_COOKIE,
} from '@/lib/server/oauth';

export async function GET(request: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const origin = getAppOrigin(request);

  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET?.trim()) {
    return NextResponse.redirect(
      new URL('/login?error=google_not_configured', origin)
    );
  }

  const state = createOAuthState();
  const { codeVerifier, codeChallenge } = createPkcePair();
  const redirectUri = `${origin}/api/auth/google/callback`;

  const googleUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  googleUrl.searchParams.set('client_id', clientId);
  googleUrl.searchParams.set('redirect_uri', redirectUri);
  googleUrl.searchParams.set('response_type', 'code');
  googleUrl.searchParams.set('scope', 'openid email profile');
  googleUrl.searchParams.set('state', state);
  googleUrl.searchParams.set('code_challenge', codeChallenge);
  googleUrl.searchParams.set('code_challenge_method', 'S256');
  googleUrl.searchParams.set('prompt', 'select_account');

  const response = NextResponse.redirect(googleUrl.toString());
  response.cookies.set(
    OAUTH_STATE_COOKIE,
    JSON.stringify({ state, codeVerifier }),
    {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/auth/google',
      maxAge: 600,
      secure: process.env.NODE_ENV === 'production',
    }
  );
  return response;
}
