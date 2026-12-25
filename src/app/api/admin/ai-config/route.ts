import { NextResponse } from 'next/server';
import {
  aiConfigSchema,
  getEffectiveAiConfig,
  getProviderKeyStatus,
  saveAiConfig,
} from '@/lib/server/aiConfig';
import { requireSuperAdmin } from '@/lib/server/auth';
import { jsonError, readJsonBody, requireSameOrigin } from '@/lib/server/http';
import { formatZodError } from '@/lib/server/validation';

export async function GET() {
  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  try {
    const [{ config, source }, keys] = await Promise.all([
      getEffectiveAiConfig({ bypassCache: true }),
      Promise.resolve(getProviderKeyStatus()),
    ]);

    return NextResponse.json({ config, source, keys }, { status: 200 });
  } catch (error) {
    console.error('AI config GET error:', error);
    return jsonError('Unable to load AI configuration.', 500, 'INTERNAL_ERROR');
  }
}

export async function PATCH(request: Request) {
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const auth = await requireSuperAdmin();
  if (!auth.ok) return auth.response;

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = aiConfigSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return jsonError(formatZodError(parsed.error), 400, 'VALIDATION_ERROR');
  }

  try {
    const saved = await saveAiConfig(parsed.data);
    return NextResponse.json(
      { config: saved, source: 'database', keys: getProviderKeyStatus() },
      { status: 200 }
    );
  } catch (error) {
    console.error('AI config PATCH error:', error);
    return jsonError('Unable to save AI configuration.', 500, 'INTERNAL_ERROR');
  }
}
