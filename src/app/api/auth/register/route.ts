import { NextResponse } from 'next/server';
import type { AuthUser } from '@/lib/types';
import {
  createSession,
  hashPassword,
  isSuperAdminEmail,
  setSessionCookie,
} from '@/lib/server/auth';
import { getDb, getPostgresErrorCode } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import { STARTER_NOTES } from '@/lib/server/starterNotes';
import { formatZodError, registerSchema } from '@/lib/server/validation';

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  if (process.env.ALLOW_REGISTRATION !== 'true') {
    return jsonError(
      'Registration is currently disabled.',
      403,
      'REGISTRATION_DISABLED'
    );
  }

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = registerSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  const { email, username, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  const sql = getDb();

  const promoteToAdmin = isSuperAdminEmail(email);

  try {
    const user = await sql.begin(async (tx) => {
      const [created] = await tx<AuthUser[]>`
        insert into public.users (
          username, email, password_hash, role, ai_access_status, ai_approved_at
        )
        values (
          ${username},
          ${email},
          ${passwordHash},
          ${promoteToAdmin ? 'super_admin' : 'user'},
          ${promoteToAdmin ? 'approved' : 'none'},
          ${promoteToAdmin ? tx`now()` : null}
        )
        returning
          id, username, email, display_name, avatar_url,
          role, ai_access_status, created_at::text as created_at
      `;

      for (const note of STARTER_NOTES) {
        await tx`
          insert into public.knowledge_notes (
            user_id,
            title,
            source_type,
            author_or_ref,
            summary_md,
            action_items,
            is_read,
            tags
          )
          values (
            ${created.id},
            ${note.title},
            ${note.source_type},
            ${note.author_or_ref},
            ${note.summary_md},
            ${tx.json(note.action_items)},
            false,
            ${note.tags}
          )
        `;
      }

      return created;
    });

    const { rawToken } = await createSession(user.id);
    const response = NextResponse.json({ user }, { status: 201 });
    setSessionCookie(response, rawToken);
    return response;
  } catch (error) {
    if (getPostgresErrorCode(error) === '23505') {
      return jsonError(
        'Username or email is already registered.',
        409,
        'USER_EXISTS'
      );
    }
    console.error('Register error:', error);
    return jsonError('Unable to create account right now.', 500, 'INTERNAL_ERROR');
  }
}
