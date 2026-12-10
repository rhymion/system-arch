'use server';

// Server actions of the board editor (components/puzzle/BoardEditor.tsx). The caller must be
// signed in; each action checks the read permissions of what it returns.
//
// - getStageConfig: the stage definition the editor draws and checks against.
// - getAfterClearInfo: what follows a clear (requirements §4-6, §4-7): the stage's quiz, the
//   player's record of the stage, and the next stage.
// - openStage: the player's draft for a stage (the newest one), or a new one, to go to the next
//   stage. The draft is created through the permission-checked entry point.
// - saveDraftAndOpenStage: "Next stage" on the edit form. Saves the board being edited, which
//   records a clear the saved board makes (lib/puzzle/progress.ts), then opens the next stage as
//   openStage does.

import prisma from '@/lib/prisma';
import { getModelPermissions, getSessionUserIdOrThrow } from '@/lib/authz';
import { AppError, type ActionFailure } from '@/lib/_errors';
import { enforceActionRateLimit } from '@/lib/rate-limit/action';
import { logSecurityEventForError } from '@/lib/security-event';
import { checkedAddUserDraft, checkedUpdateUserDraft } from '@/lib/user_draft/checked';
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
  return openStageFor(userId, stageId);
}

export type SaveAndOpenResult = { ok: true; draftId: string } | ActionFailure;

/**
 * Save the draft being edited, then open the next stage (the caller's draft for it).
 *
 * The save goes through the permission-checked update (checkedUpdateUserDraft), so it runs the
 * same checks and save hooks as the form's "Save": the placement rules, the board sync and the
 * clear record. The draft keeps its stage; only the layout is saved.
 *
 * `baseLayout` is the layout the editor was opened with. The update is refused with CONFLICT
 * when the stored layout is no longer that one (saved meanwhile from another tab or the API),
 * the same check the form makes with its snapshot of the record.
 *
 * Failures come back as an ActionFailure (the form's error messages apply). A refused save
 * leaves the draft as it was; when the save went through but the next stage cannot be opened,
 * the board stays saved.
 */
export async function saveDraftAndOpenStage(
  draftId: string,
  baseLayout: string,
  layout: string,
  nextStageId: string,
): Promise<SaveAndOpenResult> {
  try {
    const userId = await getSessionUserIdOrThrow();
    if (
      typeof draftId !== 'string' || draftId === ''
      || typeof nextStageId !== 'string' || nextStageId === ''
      || typeof baseLayout !== 'string' || typeof layout !== 'string'
    ) {
      throw new AppError('VALIDATION', 'draft id, layouts and stage id required');
    }
    await enforceActionRateLimit(userId);
    const current = await prisma.user_draft.findUnique({
      where: { id: draftId },
      select: { id: true, stage_id: true, board_id: true },
    });
    if (!current) throw new AppError('NOT_FOUND', 'Not found');
    // The record as the editor saw it: the stage and the board are the stored ones (the board
    // editor changes neither), the layout is the one it was opened with.
    const snapshot = JSON.stringify({ id: current.id, stage_id: current.stage_id, layout: baseLayout, board_id: current.board_id });
    await checkedUpdateUserDraft(userId, draftId, current.stage_id, layout, snapshot);
    return { ok: true, ...(await openStageFor(userId, nextStageId)) };
  } catch (e) {
    logSecurityEventForError(e);
    if (e instanceof AppError) {
      return {
        ok: false,
        errorCode: e.code,
        field: e.field,
        reason: e.reason,
        ...(e.messageKey ? { messageKey: e.messageKey, messageArgs: e.messageArgs } : {}),
      };
    }
    throw e;
  }
}

async function openStageFor(userId: string, stageId: string): Promise<{ draftId: string }> {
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
