// Post-delete hook for drill (write-once stub, kept in prj/). Nothing to do: a drill's board is
// its own layout column, so it goes with the row. The player's clear record
// (user_stage_progress, with the board of the best clear) is kept.
import type { PrismaClient } from '@/app/generated/prisma/client';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function afterDelete(_tx: Tx, _entityId: string): Promise<void> {}
