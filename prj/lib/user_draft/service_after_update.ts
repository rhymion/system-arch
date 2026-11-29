// Post-update hook for user_draft (write-once stub, kept in prj/). Runs inside the update
// transaction: rewrites the draft's board from the saved layout, so the draft and its whole
// board are saved together (or rolled back together).
import type { PrismaClient } from '@/app/generated/prisma/client';
import { syncDraftBoard } from '@/lib/puzzle/board_sync';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function afterUpdate(tx: Tx, entityId: string): Promise<void> {
  await syncDraftBoard(tx, entityId, { createBoard: false });
}
