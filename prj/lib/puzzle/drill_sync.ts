// Server side: give a saved drill a board for its stage, inside the transaction that saves it.
// Called from lib/drill/service_after_create.ts and service_after_update.ts.
//
// A drill's board is drill.layout itself. A layout for another stage (or an empty / unreadable
// one) is replaced by the stage's pre-placed board: that is how a new drill starts, and what
// happens when a drill is moved to another stage. The board editor is the only editor of the
// layout, so unreadable text (sent through the API) is not kept: nothing on the page could
// repair it.
//
// The replacement is a second update of the drill through its checked entry point, in the save's
// transaction (checkedUpdateDrillInTx, rhymion/app-generator#1502), by the user who saved it. That
// update runs the drill's hooks again, which find the board in place and record any clear, so the
// caller does not record it a second time (see the return value).

import type { PrismaClient } from '@/app/generated/prisma/client';
import { checkedUpdateDrillInTx } from '@/lib/drill/checked';
import { EMPTY_LAYOUT, parseLayout, serializeLayout } from './layout';
import { loadStageConfig } from './stage_config';
import type { Layout } from './types';

export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

/**
 * Replace the drill's layout with its stage's pre-placed board when it is not a board for that
 * stage. True when the drill was saved again (its hooks have then already run on the new board).
 */
export async function syncDraftLayout(tx: Tx, draftId: string): Promise<boolean> {
  const draft = await tx.drill.findUnique({
    where: { id: draftId },
    select: { stage_id: true, layout: true, updater_id: true },
  });
  if (!draft) return false;
  const parsed: Layout = parseLayout(draft.layout) ?? { ...EMPTY_LAYOUT };
  if (parsed.stageId === draft.stage_id) return false;
  const config = await loadStageConfig(tx, draft.stage_id);
  if (!config) return false;
  const layoutText = serializeLayout({ ...config.preplaced, stageId: draft.stage_id });
  if (layoutText === draft.layout) return false;
  await checkedUpdateDrillInTx(tx, draft.updater_id, draftId, draft.stage_id, layoutText, null);
  return true;
}
