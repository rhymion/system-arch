// Custom save-time validation for board_node (write-once stub, kept in prj/).
//
// One part per cell: the ER diagram's UK(board_id, col, row). It is a plain index in the
// database (the generated Cypress helpers cannot vary a second unique key), so it is checked
// here for parts saved through the board_node pages / API. The board editor checks it too
// (lib/puzzle/rules.ts).
//
// A part on a board a stage uses (its pre-placed board, or a stage_check's board) is also held to
// that stage's placement rules: inside the grid, an allowed part, no more than the stage allows,
// fixed parts left as they are (lib/puzzle/stage_boards.ts).

import type { PrismaClient } from '@/app/generated/prisma/client';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';
import { issueAddedByBoardChange, nodeIssueField } from '@/lib/puzzle/stage_boards';

type Tx = Pick<PrismaClient, 'stage' | 'part_type' | 'board' | 'board_node' | 'board_edge'>;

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

  const partTypeId = typeof data.part_type_id === 'string' ? data.part_type_id : null;
  const name = typeof data.name === 'string' ? data.name : '';
  if (!partTypeId) return;
  const node = { key: name, partTypeId, col, row, ...(data.locked === true ? { locked: true } : {}) };
  const issue = await issueAddedByBoardChange(tx, boardId, (layout, keyById) => {
    const oldKey = currentId ? keyById.get(currentId) : undefined;
    if (oldKey === undefined) return { ...layout, nodes: [...layout.nodes, node] };
    return {
      ...layout,
      nodes: layout.nodes.map((n) => (n.key === oldKey ? node : n)),
      edges: layout.edges.map((e) => ({ from: e.from === oldKey ? name : e.from, to: e.to === oldKey ? name : e.to })),
    };
  });
  if (issue) throwRuleIssue(issue, nodeIssueField(issue));
}
