'use server';

// Server actions of the board editor (components/puzzle/BoardEditor.tsx). The caller must be
// signed in; each action checks the read permissions of what it returns.
//
// - getStageConfig: the stage definition the editor draws and checks against.
// - getAfterClearInfo: what follows a clear (requirements §4-6, §4-7): the stage's quiz, the
//   player's record of the stage, and the next stage.
// - openStage: the player's draft for a stage (the newest one), or a new one, to go to the next
//   stage. The draft is created through the permission-checked entry point.

import prisma from '@/lib/prisma';
import { getModelPermissions, getSessionUserIdOrThrow } from '@/lib/authz';
import { AppError } from '@/lib/_errors';
import { checkedAddUserDraft } from '@/lib/user_draft/checked';
import { loadAfterClearInfo, type AfterClearInfo } from './after_clear';
import { loadStageConfig } from './stage_config';
import type { StageConfig } from './types';

async function canRead(model: string, userId: string): Promise<boolean> {
  return (await getModelPermissions(model, userId)).permissions.read;
}

export type { AfterClearInfo };

export async function getStageConfig(stageId: string): Promise<StageConfig | null> {
  const userId = await getSessionUserIdOrThrow();
  if (typeof stageId !== 'string' || stageId === '') return null;
  const [stageOk, partOk] = await Promise.all([canRead('stage', userId), canRead('part_type', userId)]);
  if (!stageOk || !partOk) {
    throw new AppError('PERMISSION_DENIED', 'stage / part_type read permission required');
  }
  return loadStageConfig(prisma, stageId);
}

export async function getAfterClearInfo(stageId: string): Promise<AfterClearInfo | null> {
  const userId = await getSessionUserIdOrThrow();
  if (typeof stageId !== 'string' || stageId === '') return null;
  return loadAfterClearInfo(prisma, userId, stageId);
}

/** The id of the caller's draft for the stage: their newest one, or a new one. */
export async function openStage(stageId: string): Promise<{ draftId: string }> {
  const userId = await getSessionUserIdOrThrow();
  if (typeof stageId !== 'string' || stageId === '') throw new AppError('VALIDATION', 'stage id required');
  if (await canRead('user_draft', userId)) {
    const own = await prisma.user_draft.findFirst({
      where: { creator_id: userId, stage_id: stageId },
      orderBy: { updated_at: 'desc' },
      select: { id: true },
    });
    if (own) return { draftId: own.id };
  }
  // An empty layout: the save hook gives the new draft the stage's pre-placed board.
  const created = await checkedAddUserDraft(userId, stageId, '');
  return { draftId: created.id };
}
