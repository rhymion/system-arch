// Server side: record a stage clear (user_stage_progress) when a saved drill clears its stage.
// Called from the drill save hooks, inside the same transaction, so a clear is recorded exactly
// when a board that clears the stage is saved, by whatever path saved it (the edit page, the REST
// API, the mobile app), and a failed save leaves no clear behind.
//
// The clear is decided here, on the server, from the saved layout (clear_check.ts). It is written
// through the checked entry points of user_stage_progress, in the drill save's transaction
// (checked*InTx, rhymion/app-generator#1502), as the drill's owner: the record is theirs. The
// record's own save check (lib/user_stage_progress/service_validation_custom.ts) plays the board
// through again, so no path stores a clear that was not made.

import { checkedAddUserStageProgressInTx, checkedUpdateUserStageProgressInTx } from '@/lib/user_stage_progress/checked';
import { evaluateClear } from './clear_check';
import type { Tx } from './drill_sync';

export type ClearOutcome = 'notCleared' | 'recorded' | 'notImproved';

/**
 * Record the drill's clear in its owner's user_stage_progress for the stage.
 *
 * - First clear of the stage (or of a newer revision of it): cleared_at = now.
 * - The best (lowest) monthly cost is kept, with the board of the best clear (cleared_layout).
 * - A clear that is not cheaper than the recorded one on the same revision changes nothing.
 * - A stage without goals cannot be cleared.
 */
export async function recordDraftClear(tx: Tx, draftId: string): Promise<ClearOutcome> {
  const draft = await tx.drill.findUnique({
    where: { id: draftId },
    select: { stage_id: true, layout: true, creator_id: true },
  });
  if (!draft) return 'notCleared';
  const clear = await evaluateClear(tx, draft.stage_id, draft.layout);
  if (!clear) return 'notCleared';

  const existing = await tx.user_stage_progress.findUnique({
    where: { creator_id_stage_id: { creator_id: draft.creator_id, stage_id: draft.stage_id } },
  });
  const sameRevision = Boolean(existing?.cleared_at) && existing?.cleared_stage_revision === clear.revision;
  if (sameRevision && existing?.best_cost != null && existing.best_cost <= clear.cost) return 'notImproved';

  const clearedAt = sameRevision && existing?.cleared_at ? existing.cleared_at : new Date();
  if (existing) {
    await checkedUpdateUserStageProgressInTx(
      tx, draft.creator_id, existing.id,
      draft.stage_id, existing.card_seen_at, clearedAt, clear.cost, clear.revision, clear.layoutText, null,
    );
  } else {
    await checkedAddUserStageProgressInTx(
      tx, draft.creator_id,
      draft.stage_id, null, clearedAt, clear.cost, clear.revision, clear.layoutText,
    );
  }
  return 'recorded';
}
