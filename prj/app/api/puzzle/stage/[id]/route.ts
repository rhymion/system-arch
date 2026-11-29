// GET /api/puzzle/stage/:id — a stage as the board needs it, for clients without the Web's
// server actions (the mobile app's board, mobile/components/user_draft/custom/fields/Layout.tsx).
// Read-only. Returns { config, afterClear }:
//   config     — the stage definition the board draws, checks and simulates (StageConfig)
//   afterClear — the stage's quiz, the caller's record of it and the next stage (AfterClearInfo)
// The caller needs read permission on stage and part_type (403 otherwise); the quiz and the
// record are left out when the caller may not read them.
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, requireApiPermission, handleApiError } from '@/lib/api-auth';
import { getRateLimiter } from '@/lib/rate-limit';
import prisma from '@/lib/prisma';
import { loadAfterClearInfo } from '@/lib/puzzle/after_clear';
import { loadStageConfig } from '@/lib/puzzle/stage_config';

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const { userId } = await authenticate(request);
    const rl = await getRateLimiter().check('api:read', userId);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'rate_limited', retryAfter: rl.retryAfterSeconds },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds), 'X-RateLimit-Bucket': 'api:read' } },
      );
    }
    await requireApiPermission(userId, 'stage', 'read');
    await requireApiPermission(userId, 'part_type', 'read');
    const config = await loadStageConfig(prisma, id);
    if (!config) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const afterClear = await loadAfterClearInfo(prisma, userId, id);
    return NextResponse.json({ config, afterClear });
  } catch (error) {
    return handleApiError(error);
  }
}
