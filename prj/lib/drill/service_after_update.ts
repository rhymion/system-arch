// Post-update hook for drill (write-once stub, kept in prj/). Runs inside the update
// transaction: a drill moved to another stage starts over from that stage's pre-placed board
// (lib/puzzle/drill_sync.ts), and a clear the saved board makes is recorded
// (lib/puzzle/progress.ts).
import type { PrismaClient } from '@/app/generated/prisma/client';
import { syncDraftLayout } from '@/lib/puzzle/drill_sync';
import { recordDraftClear } from '@/lib/puzzle/progress';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function afterUpdate(tx: Tx, entityId: string): Promise<void> {
  await syncDraftLayout(tx, entityId);
  await recordDraftClear(tx, entityId);
}
