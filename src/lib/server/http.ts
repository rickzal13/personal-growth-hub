import { NextResponse } from 'next/server';

export function jsonError(
  message: string,
  status: number,
  code?: string
): NextResponse {
  return NextResponse.json(
    code ? { error: message, code } : { error: message },
    { status }
  );
}

export async function readJsonBody(
  request: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse }> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: jsonError('Invalid JSON request body.', 400, 'INVALID_JSON'),
    };
  }
}

/**
 * Basic CSRF defense-in-depth for state-changing requests.
 * Rejects browser requests whose Origin host does not match the server Host.
 */
export function requireSameOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get('origin');
  if (!origin) {
    return null;
  }

  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = (forwardedHost ?? request.headers.get('host') ?? '').split(',')[0].trim();

  if (!host) {
    return null;
  }

  try {
    const originHost = new URL(origin).host;
    if (originHost !== host) {
      return jsonError('Cross-origin request rejected.', 403, 'CSRF_REJECTED');
    }
    return null;
  } catch {
    return jsonError('Invalid Origin header.', 403, 'INVALID_ORIGIN');
  }
}
