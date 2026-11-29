// Post-create hook for user_draft (write-once stub, kept in prj/). Runs inside the create
// transaction: creates the draft's board and writes the layout to it — a new draft starts from
// the stage's pre-placed board unless the request already carried a layout for that stage.
import type { PrismaClient } from '@/app/generated/prisma/client';
import { syncDraftBoard } from '@/lib/puzzle/board_sync';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function afterCreate(tx: Tx, entityId: string): Promise<void> {
  await syncDraftBoard(tx, entityId, { createBoard: true });
}
