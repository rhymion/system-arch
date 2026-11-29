// Custom save-time validation for stage (write-once stub, kept in prj/).
//
// The stage's pre-placed board must fit the stage as it is being saved: every part inside the
// grid (grid_cols × grid_rows), one per cell, connected only as the parts allow, and no more of
// an available part than its max_count (which counts the pre-placed ones). Checked here because
// the grid and the available parts are edited on this form; the board's own rows are checked
// when they are edited (lib/board_node/, lib/board_edge/). See lib/puzzle/stage_boards.ts.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';
import { loadBoardLayout, stageBoardIssues } from '@/lib/puzzle/stage_boards';
import { loadParts } from '@/lib/puzzle/stage_config';

type Tx = Pick<PrismaClient, 'stage' | 'part_type' | 'board' | 'board_node' | 'board_edge'>;

function availableOf(data: Record<string, unknown>): { partTypeId: string; maxCount: number }[] {
  const items = Array.isArray(data.available_parts) ? data.available_parts : [];
  return items.flatMap((i) => {
    const item = i as { part_type_id?: unknown; max_count?: unknown };
    return typeof item.part_type_id === 'string' && typeof item.max_count === 'number'
      ? [{ partTypeId: item.part_type_id, maxCount: item.max_count }]
      : [];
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
  if (!boardId || gridCols === null || gridRows === null) return;

  const { layout } = await loadBoardLayout(tx, boardId);
  if (!layout.nodes.length) return;
  const available = availableOf(data);
  const parts = await loadParts(tx, [...layout.nodes.map((n) => n.partTypeId), ...available.map((a) => a.partTypeId)]);
  const issues = stageBoardIssues(layout, { gridCols, gridRows, parts, available, preplaced: layout }, 'preplaced');
  if (issues.length) throwRuleIssue(issues[0], issues[0].code === 'outOfGrid' ? 'grid_cols' : 'preplaced_board_id');
}
