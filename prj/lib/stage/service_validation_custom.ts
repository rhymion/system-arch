// Custom save-time validation for stage (write-once stub, kept in prj/).
//
// The stage's pre-placed board must fit the stage as it is being saved: every part inside the
// grid (grid_cols × grid_rows), one per cell, connected only as the parts allow, and no more of
// an available part than its max_count (which counts the pre-placed ones). Checked here because
// the grid, the available parts and the board are chosen on this form. A board saved on its own
// pages is checked against the stages that use it (lib/board/service_validation_custom.ts). See
// lib/puzzle/stage_boards.ts.
//
// A failure event that names a part (stage_event.target_node_key) must name a part of that board,
// when the stage has one: the part stops on the player's copy of it, found by the same name.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { AppError } from '@/lib/_errors';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';
import { EMPTY_LAYOUT, parseLayout } from '@/lib/puzzle/layout';
import { preplacedBoardIssues } from '@/lib/puzzle/stage_boards';
import { loadParts } from '@/lib/puzzle/stage_config';

type Tx = Pick<PrismaClient, 'part_type' | 'board'>;

function availableOf(data: Record<string, unknown>): { partTypeId: string; maxCount: number }[] {
  const items = Array.isArray(data.available_parts) ? data.available_parts : [];
  return items.flatMap((i) => {
    const item = i as { part_type_id?: unknown; max_count?: unknown };
    return typeof item.part_type_id === 'string' && typeof item.max_count === 'number'
      ? [{ partTypeId: item.part_type_id, maxCount: item.max_count }]
      : [];
  });
}

function eventNodeKeysOf(data: Record<string, unknown>): string[] {
  const items = Array.isArray(data.events) ? data.events : [];
  return items.flatMap((i) => {
    const key = (i as { target_node_key?: unknown }).target_node_key;
    return typeof key === 'string' && key.trim() !== '' ? [key.trim()] : [];
  });
}

export async function validateCustomRules(
  rawTx: unknown,
  data: Record<string, unknown>,
  _currentId: string | null,
  _prevRow: Record<string, unknown> | null,
  _actorId: string,
): Promise<void> {
  const tx = rawTx as Tx;
  const boardId = typeof data.preplaced_board_id === 'string' && data.preplaced_board_id !== '' ? data.preplaced_board_id : null;
  const gridCols = typeof data.grid_cols === 'number' ? data.grid_cols : null;
  const gridRows = typeof data.grid_rows === 'number' ? data.grid_rows : null;
  const board = boardId ? await tx.board.findUnique({ where: { id: boardId }, select: { layout: true } }) : null;
  // The board's save refuses unreadable text; a board that is gone is reported by the FK check.
  const layout = parseLayout(board?.layout) ?? EMPTY_LAYOUT;

  // A stage without a pre-placed board (or with an empty one) has nothing to check: an event that
  // names a part then stops nothing, like one naming a part the player has not placed.
  if (!layout.nodes.length) return;

  if (gridCols !== null && gridRows !== null) {
    const available = availableOf(data);
    const parts = await loadParts(tx, [...layout.nodes.map((n) => n.partTypeId), ...available.map((a) => a.partTypeId)]);
    const issues = preplacedBoardIssues(layout, { gridCols, gridRows, parts, available });
    if (issues.length) throwRuleIssue(issues[0], issues[0].code === 'outOfGrid' ? 'grid_cols' : 'preplaced_board_id');
  }

  const keys = new Set(layout.nodes.map((n) => n.key));
  const unknown = eventNodeKeysOf(data).find((key) => !keys.has(key));
  if (unknown !== undefined) {
    throw new AppError(
      'VALIDATION',
      `stage event names a part not on the pre-placed board: ${unknown}`,
      'events',
      undefined,
      'ValidationMessages.stageEventUnknownNode',
      { node: unknown },
    );
  }
}
