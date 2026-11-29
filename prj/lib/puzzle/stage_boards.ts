// Server side: the placement rules (rules.ts) applied to the boards a stage is built from, when
// they are edited on the admin pages (board_node, board_edge, stage_check, stage) instead of in
// the board editor.
//
// A board is held to a stage's rules in one of two roles:
//   - `preplaced`: the stage's pre-placed board (stage.preplaced_board_id). Any part may be
//     pre-placed; it must fit on the stage's grid, one part per cell, connect only as the parts
//     allow, and not hold more of an available part than the stage's max_count.
//   - `check`: a stage_check's board, a board a player could make. It must pass every rule the
//     board editor checks, including the stage's fixed pre-placed parts (validateLayout()).
// A board no stage uses (a player's draft, a cleared copy, a board being prepared) is not
// checked here; drafts are checked when they are saved (lib/user_draft/).

import type { PrismaClient } from '@/app/generated/prisma/client';
import { countByPart, validateLayout, type RuleIssue } from './rules';
import { loadStageConfig } from './stage_config';
import type { Layout, StageConfig } from './types';

type Db = Pick<PrismaClient, 'stage' | 'part_type' | 'board' | 'board_node' | 'board_edge'>;

export type BoardRole = 'preplaced' | 'check';
type Ctx = Pick<StageConfig, 'gridCols' | 'gridRows' | 'parts' | 'available' | 'preplaced'>;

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

/** The stages that hold this board to their rules, and in which role. */
export async function stagesOfBoard(db: Db, boardId: string): Promise<{ stageId: string; role: BoardRole }[]> {
  const board = await db.board.findUnique({
    where: { id: boardId },
    select: { preplaced_stages: { select: { id: true } }, stage_check: { select: { stage_id: true } } },
  });
  if (!board) return [];
  return [
    ...board.preplaced_stages.map((s) => ({ stageId: s.id, role: 'preplaced' as const })),
    ...(board.stage_check ? [{ stageId: board.stage_check.stage_id, role: 'check' as const }] : []),
  ];
}

/** Every rule of the stage the board breaks in that role. */
export function stageBoardIssues(layout: Layout, ctx: Ctx, role: BoardRole): RuleIssue[] {
  if (role === 'check') return validateLayout(layout, ctx);
  // Pre-placed: the board is its own starting state, so any part may be on it, and the stage's
  // max_count (which counts the pre-placed ones) caps the available parts.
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

const sameIssue = (a: RuleIssue, b: RuleIssue) => a.code === b.code && JSON.stringify(a.args) === JSON.stringify(b.args);

/**
 * The first rule a change to a board would newly break, for any stage that uses the board, or
 * null. Only issues the change adds count, so a board that already broke a rule (a stage whose
 * grid was made smaller afterwards) can still be fixed one row at a time.
 */
export async function issueAddedByBoardChange(
  db: Db,
  boardId: string,
  change: (layout: Layout, keyById: Map<string, string>) => Layout,
): Promise<RuleIssue | null> {
  const stages = await stagesOfBoard(db, boardId);
  if (!stages.length) return null;
  const { layout: before, keyById } = await loadBoardLayout(db, boardId);
  const after = change(before, keyById);
  const partIds = [...before.nodes, ...after.nodes].map((n) => n.partTypeId);
  for (const { stageId, role } of stages) {
    const config = await loadStageConfig(db, stageId, partIds);
    if (!config) continue;
    const was = stageBoardIssues(before, config, role);
    const added = stageBoardIssues(after, config, role).find((i) => !was.some((w) => sameIssue(w, i)));
    if (added) return added;
  }
  return null;
}

/** The form field a rule issue about one board_node belongs to. */
export function nodeIssueField(issue: RuleIssue): string {
  switch (issue.code) {
    case 'outOfGrid':
    case 'cellOccupied':
      return 'col';
    case 'unknownPart':
    case 'overLimit':
      return 'part_type_id';
    case 'lockedChanged':
      return 'locked';
    default:
      return 'name';
  }
}
