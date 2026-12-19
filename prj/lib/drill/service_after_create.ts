// Post-create hook for drill (write-once stub, kept in prj/). Runs inside the create
// transaction: a new drill starts from the stage's pre-placed board unless the request already
// carried a board for that stage (lib/puzzle/drill_sync.ts), and a clear the saved board makes is
// recorded (lib/puzzle/progress.ts).
import type { PrismaClient } from '@/app/generated/prisma/client';
import { syncDraftLayout } from '@/lib/puzzle/drill_sync';
import { recordDraftClear } from '@/lib/puzzle/progress';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function afterCreate(tx: Tx, entityId: string): Promise<void> {
  // A drill saved again with its stage's board has had its hooks run on that board already.
  if (await syncDraftLayout(tx, entityId)) return;
  await recordDraftClear(tx, entityId);
}
