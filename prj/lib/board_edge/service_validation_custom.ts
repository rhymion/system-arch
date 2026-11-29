// Custom save-time validation for board_edge (write-once stub, kept in prj/).
//
// Structural rules for a line saved through the board_edge pages / API:
//   - both ends are parts of the line's own board (the ER diagram's composite FK
//     (board_id, from_node_id/to_node_id) → board_node(board_id, id), which Prisma cannot declare);
//   - not a line from a part to itself, not a second line between the same two parts;
//   - the source part's max_outgoing is not exceeded;
//   - no loop.
//
// Which parts may connect (part_connection_rule) is checked only on a board a stage uses (its
// pre-placed board or a stage_check's board, lib/puzzle/stage_boards.ts), and where players
// place parts (the board editor and lib/user_draft/service_validation_custom.ts). It is not
// checked on other boards: the generated Cypress helpers create part types with no connection
// rules (the helper_custom.ts hook cannot set a many-to-many) on boards no stage uses, so the
// generated API specs could not create a line at all.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { AppError } from '@/lib/_errors';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';
import { issueAddedByBoardChange } from '@/lib/puzzle/stage_boards';

type Tx = Pick<PrismaClient, 'stage' | 'part_type' | 'board' | 'board_node' | 'board_edge'>;

export async function validateCustomRules(
  rawTx: unknown,
  data: Record<string, unknown>,
  currentId: string | null,
  prevRow: Record<string, unknown> | null,
  _actorId: string,
): Promise<void> {
  const tx = rawTx as Tx;
  const boardId = typeof data.board_id === 'string' ? data.board_id : null;
  const fromId = typeof data.from_node_id === 'string' ? data.from_node_id : null;
  const toId = typeof data.to_node_id === 'string' ? data.to_node_id : null;
  if (!boardId || !fromId || !toId) return; // the generated required-field checks report these

  const [from, to] = await Promise.all([
    tx.board_node.findUnique({ where: { id: fromId }, include: { part_type: { select: { name: true, max_outgoing: true } } } }),
    tx.board_node.findUnique({ where: { id: toId }, include: { part_type: { select: { name: true } } } }),
  ]);
  if (!from || !to) return; // the generated FK checks report these
  const label = (n: { name: string; part_type: { name: string } }) => `${n.part_type.name} (${n.name})`;

  for (const [node, field] of [[from, 'from_node_id'], [to, 'to_node_id']] as const) {
    if (node.board_id !== boardId) {
      throw new AppError('VALIDATION', `board_edge.${field} is on another board`, field, undefined,
        'ValidationMessages.boardEdgeOtherBoard', { node: label(node) });
    }
  }
  if (fromId === toId) throwRuleIssue({ code: 'edgeSelf', args: { node: label(from) } }, 'to_node_id');

  const others = await tx.board_edge.findMany({
    where: { board_id: boardId, ...(currentId ? { id: { not: currentId } } : {}) },
    select: { from_node_id: true, to_node_id: true },
  });
  if (others.some((e) => e.from_node_id === fromId && e.to_node_id === toId)) {
    throwRuleIssue({ code: 'edgeDuplicate', args: { from: label(from), to: label(to) } }, 'to_node_id');
  }
  const max = from.part_type.max_outgoing;
  if (max !== null && others.filter((e) => e.from_node_id === fromId).length >= max) {
    throwRuleIssue({ code: 'tooManyOutgoing', args: { node: label(from), max } }, 'from_node_id');
  }
  // A path to → … → from plus this line would be a loop.
  const next = new Map<string, string[]>();
  for (const e of others) next.set(e.from_node_id, [...(next.get(e.from_node_id) ?? []), e.to_node_id]);
  const seen = new Set<string>();
  const stack = [toId];
  while (stack.length) {
    const k = stack.pop()!;
    if (k === fromId) throwRuleIssue({ code: 'cycle', args: { from: label(from), to: label(to) } }, 'to_node_id');
    if (seen.has(k)) continue;
    seen.add(k);
    stack.push(...(next.get(k) ?? []));
  }

  // The stage's rules, on a board a stage uses: the connection rules above all.
  const issue = await issueAddedByBoardChange(tx, boardId, (layout, keyById) => {
    const prevFrom = currentId && typeof prevRow?.from_node_id === 'string' ? keyById.get(prevRow.from_node_id) : undefined;
    const prevTo = currentId && typeof prevRow?.to_node_id === 'string' ? keyById.get(prevRow.to_node_id) : undefined;
    let removed = false;
    const edges = layout.edges.filter((e) => {
      if (!removed && e.from === prevFrom && e.to === prevTo) {
        removed = true;
        return false;
      }
      return true;
    });
    return { ...layout, edges: [...edges, { from: keyById.get(fromId) ?? fromId, to: keyById.get(toId) ?? toId }] };
  });
  if (issue) throwRuleIssue(issue, issue.code === 'tooManyOutgoing' ? 'from_node_id' : 'to_node_id');
}
