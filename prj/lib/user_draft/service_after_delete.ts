// Post-delete hook for user_draft (write-once stub, kept in prj/). The draft's board has no other
// owner, so it goes with the draft (user_draft.board_id is SetNull; the board itself is removed
// here, inside the delete transaction).
import type { PrismaClient } from '@/app/generated/prisma/client';
import { deleteOrphanDraftBoards } from '@/lib/puzzle/board_sync';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function afterDelete(tx: Tx, _entityId: string): Promise<void> {
  await deleteOrphanDraftBoards(tx);
}
