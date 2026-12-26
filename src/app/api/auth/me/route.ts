import { NextResponse } from 'next/server';
import { requireApiAuthOrPat } from '@/lib/server/auth';

export async function GET(request: Request) {
  const auth = await requireApiAuthOrPat(request);
  if (!auth.ok) return auth.response;

  return NextResponse.json({ user: auth.user }, { status: 200 });
}
