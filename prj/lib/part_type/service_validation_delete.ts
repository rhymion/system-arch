// Pre-delete validation for part_type (write-once stub, kept in prj/).
//
// Boards are JSON text (board.layout, drill.layout, user_stage_progress.cleared_layout; see
// lib/puzzle/types.ts Layout), so no foreign key stops the deletion of a part type a board still
// holds. This does: a board with a part of an unknown type can be neither drawn nor played.
// serializeLayout (lib/puzzle/layout.ts) writes every part as `"partTypeId":"<id>"`, which is
// what is searched for.
import type { PrismaClient } from '@/app/generated/prisma/client';
import { AppError } from '@/lib/_errors';

type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

export async function validateOnDelete(
  tx: Tx,
  entityId: string,
  _prevRow: Record<string, unknown>,
): Promise<void> {
  const needle = `"partTypeId":${JSON.stringify(entityId)}`;
  const [board, drill, progress] = await Promise.all([
    tx.board.findFirst({ where: { layout: { contains: needle } }, select: { name: true } }),
    tx.drill.count({ where: { layout: { contains: needle } } }),
    tx.user_stage_progress.count({ where: { cleared_layout: { contains: needle } } }),
  ]);
  if (board) {
    throw new AppError(
      'VALIDATION', `part type is on board ${board.name}`, undefined, undefined,
      'ValidationMessages.partTypeOnBoard', { board: board.name },
    );
  }
  if (drill || progress) {
    throw new AppError(
      'VALIDATION', 'part type is on players\' boards', undefined, undefined,
      'ValidationMessages.partTypeOnPlayerBoards', { count: drill + progress },
    );
  }
}
