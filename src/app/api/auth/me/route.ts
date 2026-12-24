import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/server/auth';

export async function GET() {
  const auth = await requireApiAuth();
  if (!auth.ok) return auth.response;

  return NextResponse.json({ user: auth.user }, { status: 200 });
}
