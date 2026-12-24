import { NextResponse } from 'next/server';
import { hasAiAccess, requireApiAuth } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { jsonError, requireSameOrigin } from '@/lib/server/http';

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  if (hasAiAccess(auth.user)) {
    return NextResponse.json(
      { ai_access_status: 'approved' },
      { status: 200 }
    );
  }

  try {
    const sql = getDb();
    const [updated] = await sql<{ ai_access_status: string }[]>`
      update public.users
      set
        ai_access_status = 'pending',
        ai_requested_at = now()
      where id = ${auth.user.id}
        and ai_access_status in ('none', 'rejected', 'pending')
      returning ai_access_status
    `;

    return NextResponse.json(
      { ai_access_status: updated?.ai_access_status ?? 'pending' },
      { status: 200 }
    );
  } catch (error) {
    console.error('Request AI access error:', error);
    return jsonError('Unable to submit AI access request.', 500, 'INTERNAL_ERROR');
  }
}
