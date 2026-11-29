// Server side: what follows a clear (requirements §4-6, §4-7) — the stage's quiz, the caller's
// own record of the stage, and the next stage. Used by the board editor's server action
// (actions.ts, Web) and the puzzle REST route (app/api/puzzle/stage/[id]/route.ts, mobile).
//
// Read permissions are checked here: stage (required, else PERMISSION_DENIED), quiz and
// user_stage_progress (optional: what the caller may not read is left out).

import type { PrismaClient } from '@/app/generated/prisma/client';
import { getModelPermissions } from '@/lib/authz';
import { AppError } from '@/lib/_errors';
import type { AfterClearInfo } from './types';

export type { AfterClearInfo };

type Db = Pick<PrismaClient, 'stage' | 'quiz' | 'user_stage_progress'>;

async function canRead(model: string, userId: string): Promise<boolean> {
  return (await getModelPermissions(model, userId)).permissions.read;
}

/** The after-clear information of a stage for this user, or null when there is no such stage. */
export async function loadAfterClearInfo(db: Db, userId: string, stageId: string): Promise<AfterClearInfo | null> {
  const [stageOk, quizOk, progressOk] = await Promise.all([
    canRead('stage', userId),
    canRead('quiz', userId),
    canRead('user_stage_progress', userId),
  ]);
  if (!stageOk) throw new AppError('PERMISSION_DENIED', 'stage read permission required');

  const stages = await db.stage.findMany({
    select: { id: true, code: true, title: true, status: true, sort_order: true, chapter: { select: { sort_order: true } } },
  });
  stages.sort((a, b) => a.chapter.sort_order - b.chapter.sort_order || a.sort_order - b.sort_order || a.code.localeCompare(b.code));
  const at = stages.findIndex((s) => s.id === stageId);
  if (at < 0) return null;
  const next = stages.slice(at + 1).find((s) => s.status === 'published') ?? null;

  const [quiz, progress] = await Promise.all([
    quizOk
      ? db.quiz.findUnique({ where: { stage_id: stageId }, include: { choices: { orderBy: { sort_order: 'asc' } } } })
      : null,
    progressOk
      ? db.user_stage_progress.findUnique({ where: { creator_id_stage_id: { creator_id: userId, stage_id: stageId } } })
      : null,
  ]);

  return {
    quiz: quiz
      ? {
        question: quiz.question,
        explanation: quiz.explanation,
        choices: quiz.choices.map((c) => ({ id: c.id, text: c.text, correct: c.is_correct })),
      }
      : null,
    progress: progress ? { clearedAt: progress.cleared_at?.toISOString() ?? null, bestCost: progress.best_cost } : null,
    nextStage: next ? { id: next.id, code: next.code, title: next.title } : null,
  };
}
