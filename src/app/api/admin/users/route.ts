import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireSuperAdmin } from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import { formatZodError } from '@/lib/server/validation';

const patchUserAiSchema = z.object({
  userId: z.uuid('Invalid user ID.'),
  action: z.enum(['approve', 'reject', 'revoke']),
});

interface AdminUserRow {
  id: string;
  username: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  role: string;
  ai_access_status: string;
  ai_requested_at: string | null;
  ai_approved_at: string | null;
  created_at: string;
}

export async function GET() {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  try {
    const sql = getDb();
    const users = await sql<AdminUserRow[]>`
      select
        id, username, email, display_name, avatar_url,
        role, ai_access_status,
        ai_requested_at::text as ai_requested_at,
        ai_approved_at::text as ai_approved_at,
        created_at::text as created_at
      from public.users
      order by
        case ai_access_status
          when 'pending' then 0
          when 'approved' then 1
          when 'none' then 2
          else 3
        end asc,
        ai_requested_at desc nulls last,
        created_at desc
    `;

    const pendingCount = users.filter((u) => u.ai_access_status === 'pending').length;

    return NextResponse.json({ users, pendingCount }, { status: 200 });
  } catch (error) {
    console.error('Admin users GET error:', error);
    return jsonError('Unable to load users.', 500, 'INTERNAL_ERROR');
  }
}

export async function PATCH(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = patchUserAiSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const { userId, action } = parsed.data;
  const nextStatus =
    action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'none';

  try {
    const sql = getDb();
    const targetRows = await sql<{ id: string; role: string }[]>`
      select id, role from public.users where id = ${userId} limit 1
    `;
    const target = targetRows[0];
    if (!target) {
      return jsonError('User not found.', 404, 'NOT_FOUND');
    }
    if (target.role === 'super_admin' && action !== 'approve') {
      return jsonError(
        'Cannot revoke AI access from a super admin.',
        400,
        'CANNOT_REVOKE_ADMIN'
      );
    }

    const [updated] = await sql<AdminUserRow[]>`
      update public.users
      set
        ai_access_status = ${nextStatus},
        ai_approved_at = case
          when ${action === 'approve'} then now()
          else null
        end
      where id = ${userId}
      returning
        id, username, email, display_name, avatar_url,
        role, ai_access_status,
        ai_requested_at::text as ai_requested_at,
        ai_approved_at::text as ai_approved_at,
        created_at::text as created_at
    `;

    return NextResponse.json({ user: updated }, { status: 200 });
  } catch (error) {
    console.error('Admin users PATCH error:', error);
    return jsonError('Unable to update user AI access.', 500, 'INTERNAL_ERROR');
  }
}
