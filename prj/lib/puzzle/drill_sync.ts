// Server side: give a saved drill a board for its stage, inside the transaction that saves it.
// Called from lib/drill/service_after_create.ts and service_after_update.ts.
//
// A drill's board is drill.layout itself. A layout for another stage (or an empty / unreadable
// one) is replaced by the stage's pre-placed board: that is how a new drill starts, and what
// happens when a drill is moved to another stage. The board editor is the only editor of the
// layout, so unreadable text (sent through the API) is not kept: nothing on the page could
// repair it.
//
// This writes the drill's own row, in the transaction of the save that is writing it: the
// generated service has no way to store a value other than the one submitted, and its checked
// entry points open a transaction of their own, so they cannot be called from here.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { EMPTY_LAYOUT, parseLayout, serializeLayout } from './layout';
import { loadStageConfig } from './stage_config';
import type { Layout } from './types';

export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

/** Replace the drill's layout with its stage's pre-placed board when it is not a board for that stage. */
export async function syncDraftLayout(tx: Tx, draftId: string): Promise<void> {
  const draft = await tx.drill.findUnique({ where: { id: draftId }, select: { stage_id: true, layout: true } });
  if (!draft) return;
  const parsed: Layout = parseLayout(draft.layout) ?? { ...EMPTY_LAYOUT };
  if (parsed.stageId === draft.stage_id) return;
  const config = await loadStageConfig(tx, draft.stage_id);
  if (!config) return;
  const layoutText = serializeLayout({ ...config.preplaced, stageId: draft.stage_id });
  if (layoutText !== draft.layout) {
    await tx.drill.update({ where: { id: draftId }, data: { layout: layoutText } });
  }
}
