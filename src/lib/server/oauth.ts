import crypto from 'node:crypto';

export const OAUTH_STATE_COOKIE = 'growthos_oauth_state';

export interface OAuthStatePayload {
  state: string;
  codeVerifier: string;
}

export function createPkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function createOAuthState(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getAppOrigin(request: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/$/, '');
  }
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  if (forwardedHost) {
    return `${forwardedProto || 'https'}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}

export function buildUsernameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'user';
  const cleaned = local
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 24);
  if (cleaned.length >= 3) {
    return cleaned;
  }
  return `user${cleaned}`.slice(0, 24);
}
