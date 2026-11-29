// Custom save-time validation for board_node (write-once stub, kept in prj/).
//
// One part per cell: the ER diagram's UK(board_id, col, row). It is a plain index in the
// database (the generated Cypress helpers cannot vary a second unique key), so it is checked
// here for parts saved through the board_node pages / API. The board editor checks it too
// (lib/puzzle/rules.ts).

import type { PrismaClient } from '@/app/generated/prisma/client';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';

type Tx = Pick<PrismaClient, 'board_node'>;

export async function validateCustomRules(
  rawTx: unknown,
  data: Record<string, unknown>,
  currentId: string | null,
  _prevRow: Record<string, unknown> | null,
  _actorId: string,
): Promise<void> {
  const tx = rawTx as Tx;
  const boardId = typeof data.board_id === 'string' ? data.board_id : null;
  const col = typeof data.col === 'number' ? data.col : null;
  const row = typeof data.row === 'number' ? data.row : null;
  if (!boardId || col === null || row === null) return;

  const taken = await tx.board_node.findFirst({
    where: { board_id: boardId, col, row, ...(currentId ? { id: { not: currentId } } : {}) },
    select: { name: true },
  });
  if (taken) {
    throwRuleIssue({ code: 'cellOccupied', args: { node: taken.name, col: col + 1, row: row + 1 } }, 'col');
  }
}
