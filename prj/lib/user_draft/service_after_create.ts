// Post-create hook for user_draft (write-once stub, kept in prj/). Runs inside the create
// transaction: creates the draft's board and writes the layout to it — a new draft starts from
// the stage's pre-placed board unless the request already carried a layout for that stage —
// and records a clear when the saved board clears the stage (lib/puzzle/progress.ts).
import type { PrismaClient } from '@/app/generated/prisma/client';
import { syncDraftBoard } from '@/lib/puzzle/board_sync';
import { recordDraftClear } from '@/lib/puzzle/progress';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function afterCreate(tx: Tx, entityId: string): Promise<void> {
  await syncDraftBoard(tx, entityId, { createBoard: true });
  await recordDraftClear(tx, entityId);
}
