// Server side: the placement rules (rules.ts) applied to a stage's pre-placed board
// (stage.preplaced_board_id), when the stage is saved on its admin page (lib/stage/).
//
// Any part may be pre-placed; the board must fit on the stage's grid, one part per cell, connect
// only as the parts allow, and not hold more of an available part than the stage's max_count.
// Pre-placed boards are written by the seed (scripts/seed-demo.ts); board_node / board_edge have no
// admin pages. A player's drill is checked against the full rules when it is saved (lib/drill/).

import type { PrismaClient } from '@/app/generated/prisma/client';
import { countByPart, validateLayout, type RuleIssue } from './rules';
import type { Layout, StageConfig } from './types';

type Db = Pick<PrismaClient, 'board_node' | 'board_edge'>;

type Ctx = Pick<StageConfig, 'gridCols' | 'gridRows' | 'parts' | 'available'>;

/** The board's rows as a layout (node keys are board_node.name), and each node's key by id. */
export async function loadBoardLayout(db: Db, boardId: string): Promise<{ layout: Layout; keyById: Map<string, string> }> {
  const [nodes, edges] = await Promise.all([
    db.board_node.findMany({ where: { board_id: boardId }, orderBy: { created_at: 'asc' } }),
    db.board_edge.findMany({ where: { board_id: boardId }, orderBy: { created_at: 'asc' } }),
  ]);
  const keyById = new Map(nodes.map((n) => [n.id, n.name]));
  return {
    layout: {
      stageId: null,
      nodes: nodes.map((n) => ({ key: n.name, partTypeId: n.part_type_id, col: n.col, row: n.row, ...(n.locked ? { locked: true } : {}) })),
      edges: edges
        .filter((e) => keyById.has(e.from_node_id) && keyById.has(e.to_node_id))
        .map((e) => ({ from: keyById.get(e.from_node_id)!, to: keyById.get(e.to_node_id)! })),
    },
    keyById,
  };
}

/** Every rule of the stage the pre-placed board breaks. */
export function preplacedBoardIssues(layout: Layout, ctx: Ctx): RuleIssue[] {
  // The board is its own starting state, so any part may be on it, and the stage's max_count
  // (which counts the pre-placed ones) caps the available parts.
  const issues = validateLayout(layout, { ...ctx, preplaced: layout });
  const counts = countByPart(layout);
  const names = new Map(ctx.parts.map((p) => [p.id, p.name]));
  for (const a of ctx.available) {
    if ((counts.get(a.partTypeId) ?? 0) > a.maxCount) {
      issues.push({ code: 'overLimit', args: { part: names.get(a.partTypeId) ?? '?', max: a.maxCount } });
    }
  }
  return issues;
}
