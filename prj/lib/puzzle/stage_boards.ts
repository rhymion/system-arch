// Server side: the placement rules (rules.ts) applied to a stage's pre-placed board
// (stage.preplaced_board_id, whose board is board.layout), when the stage is saved on its admin
// page (lib/stage/) and when a pre-placed board is saved on its own (lib/board/).
//
// Any part may be pre-placed; the board must fit on the stage's grid, one part per cell, connect
// only as the parts allow, and not hold more of an available part than the stage's max_count.
// A player's drill is checked against the full rules when it is saved (lib/drill/).

import { countByPart, validateLayout, type RuleIssue } from './rules';
import type { Layout, PartInfo, StageConfig } from './types';

type Ctx = Pick<StageConfig, 'gridCols' | 'gridRows' | 'parts' | 'available'>;

/** Far larger than any grid or limit: the checks of a board on its own, before it meets a stage. */
const UNBOUNDED = Number.MAX_SAFE_INTEGER;

/**
 * Every rule a board breaks on its own, whatever stage uses it: known parts, one part per cell and
 * cells not below zero, unique part names, and connections only as the parts allow. The grid and
 * the part limits belong to a stage (preplacedBoardIssues).
 */
export function boardShapeIssues(layout: Layout, parts: PartInfo[]): RuleIssue[] {
  const available = parts.map((p) => ({ partTypeId: p.id, maxCount: UNBOUNDED }));
  return validateLayout(layout, { gridCols: UNBOUNDED, gridRows: UNBOUNDED, parts, available, preplaced: layout });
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
