// Server side: record a stage clear (user_stage_progress) when a saved draft clears its stage.
// Called from the drill save hooks after syncDraftLayout(), inside the same transaction, so a
// clear is recorded exactly when a board that clears the stage is saved, by whatever path saved
// it (the edit page, the REST API, the mobile app).
//
// The clear is decided here, on the server, from the saved layout: the placement rules
// (rules.ts) and the simulation (simulate.ts) run again, so a client cannot report a clear it
// did not make.

import { monthlyCost, parseLayout, serializeLayout } from './layout';
import { validateLayout } from './rules';
import { simulate } from './simulate';
import { loadStageConfig } from './stage_config';
import type { Tx } from './drill_sync';

export type ClearOutcome = 'notCleared' | 'recorded' | 'notImproved';

/**
 * Record the draft's clear in its creator's user_stage_progress for the stage.
 *
 * - First clear of the stage (or of a newer revision of it): cleared_at = now.
 * - The best (lowest) monthly cost is kept, with the board of the best clear (solution).
 * - A clear that is not cheaper than the recorded one on the same revision changes nothing.
 * - A stage without goals cannot be cleared.
 */
export async function recordDraftClear(tx: Tx, draftId: string): Promise<ClearOutcome> {
  const draft = await tx.drill.findUnique({
    where: { id: draftId },
    select: { stage_id: true, layout: true, creator_id: true, updater_id: true },
  });
  if (!draft) return 'notCleared';
  const layout = parseLayout(draft.layout);
  if (!layout || layout.stageId !== draft.stage_id) return 'notCleared';
  const config = await loadStageConfig(tx, draft.stage_id);
  if (!config || config.goals.length === 0) return 'notCleared';
  if (validateLayout(layout, config).length) return 'notCleared';
  if (!simulate(layout, config).cleared) return 'notCleared';

  const stage = await tx.stage.findUnique({ where: { id: draft.stage_id }, select: { revision: true } });
  if (!stage) return 'notCleared';
  const cost = monthlyCost(layout, config.parts);
  const existing = await tx.user_stage_progress.findUnique({
    where: { creator_id_stage_id: { creator_id: draft.creator_id, stage_id: draft.stage_id } },
  });
  const sameRevision = Boolean(existing?.cleared_at) && existing?.cleared_stage_revision === stage.revision;
  if (sameRevision && existing?.best_cost != null && existing.best_cost <= cost) return 'notImproved';

  const record = {
    cleared_at: sameRevision && existing?.cleared_at ? existing.cleared_at : new Date(),
    best_cost: cost,
    cleared_stage_revision: stage.revision,
    solution: serializeLayout(layout),
    updater_id: draft.updater_id,
  };
  if (existing) {
    await tx.user_stage_progress.update({ where: { id: existing.id }, data: record });
  } else {
    await tx.user_stage_progress.create({
      data: { ...record, stage_id: draft.stage_id, creator_id: draft.creator_id },
    });
  }
  return 'recorded';
}
