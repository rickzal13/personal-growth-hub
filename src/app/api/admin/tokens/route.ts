import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createPersonalAccessToken,
  requireSuperAdmin,
} from '@/lib/server/auth';
import { getDb } from '@/lib/server/db';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import { formatZodError } from '@/lib/server/validation';

const createTokenSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Token name must be at least 2 characters.')
    .max(60, 'Token name is too long.'),
});

const uuidSchema = z.uuid('Invalid token ID.');

interface TokenRow {
  id: string;
  name: string;
  token_prefix: string;
  last_used_at: string | null;
  created_at: string;
}

export async function GET() {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  try {
    const sql = getDb();
    const tokens = await sql<TokenRow[]>`
      select
        id, name, token_prefix,
        last_used_at::text as last_used_at,
        created_at::text as created_at
      from public.personal_access_tokens
      where user_id = ${auth.user.id}
      order by created_at desc
    `;
    return NextResponse.json({ tokens }, { status: 200 });
  } catch (error) {
    console.error('PAT list error:', error);
    return jsonError('Unable to load access tokens.', 500, 'INTERNAL_ERROR');
  }
}

export async function POST(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = createTokenSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  try {
    const created = await createPersonalAccessToken(
      auth.user.id,
      parsed.data.name
    );
    return NextResponse.json(
      { token: created.record, rawToken: created.rawToken },
      { status: 201 }
    );
  } catch (error) {
    console.error('PAT create error:', error);
    return jsonError('Unable to create access token.', 500, 'INTERNAL_ERROR');
  }
}

export async function DELETE(request: NextRequest) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const rawId = request.nextUrl.searchParams.get('id');
  const parsed = uuidSchema.safeParse(rawId);
  if (!parsed.success) {
    return jsonError('Valid token id is required.', 400, 'VALIDATION_ERROR');
  }

  try {
    const sql = getDb();
    const deleted = await sql<{ id: string }[]>`
      delete from public.personal_access_tokens
      where id = ${parsed.data} and user_id = ${auth.user.id}
      returning id
    `;
    if (deleted.length === 0) {
      return jsonError('Token not found.', 404, 'NOT_FOUND');
    }
    return NextResponse.json({ deletedId: deleted[0].id }, { status: 200 });
  } catch (error) {
    console.error('PAT revoke error:', error);
    return jsonError('Unable to revoke token.', 500, 'INTERNAL_ERROR');
  }
}
