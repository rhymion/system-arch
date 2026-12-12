// Custom save-time validation for board (write-once stub, kept in prj/).
//
// A board is a pre-placed board: the parts a stage starts with, as board.layout (JSON text,
// lib/puzzle/types.ts Layout). The board editor (components/board/layout.tsx) follows these rules
// as it edits; this runs them again on save, so the REST API cannot store a board that breaks them.
//
// - The text must be a layout (an empty one is fine: a board being prepared).
// - On its own, the board must be well formed: known parts, one part per cell, unique part names,
//   and connections only as the parts allow (no cycle, no more outgoing lines than a part has).
// - For every stage that uses the board (stages may share one), it must still fit that stage
//   (lib/puzzle/stage_boards.ts) and keep every part a failure event of that stage names
//   (stage_event.target_node_key). The stage's own save checks the same when the stage changes.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { AppError } from '@/lib/_errors';
import { parseLayout } from '@/lib/puzzle/layout';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';
import { boardShapeIssues, preplacedBoardIssues } from '@/lib/puzzle/stage_boards';
import { loadParts } from '@/lib/puzzle/stage_config';

type Tx = Pick<PrismaClient, 'part_type' | 'stage'>;

export async function validateCustomRules(
  rawTx: unknown,
  data: Record<string, unknown>,
  currentId: string | null,
  _prevRow: Record<string, unknown> | null,
  _actorId: string,
): Promise<void> {
  const tx = rawTx as Tx;
  const layout = parseLayout(typeof data.layout === 'string' ? data.layout : '');
  if (layout === null) {
    throw new AppError('VALIDATION', 'board layout is not a layout', 'layout', undefined, 'ValidationMessages.boardLayoutMalformed');
  }

  const stages = currentId
    ? await tx.stage.findMany({
      where: { preplaced_board_id: currentId },
      select: { code: true, grid_cols: true, grid_rows: true, available_parts: true, events: { select: { target_node_key: true } } },
      orderBy: { code: 'asc' },
    })
    : [];
  const parts = await loadParts(tx, [
    ...layout.nodes.map((n) => n.partTypeId),
    ...stages.flatMap((s) => s.available_parts.map((a) => a.part_type_id)),
  ]);

  const shape = boardShapeIssues(layout, parts);
  if (shape.length) throwRuleIssue(shape[0], 'layout');

  const keys = new Set(layout.nodes.map((n) => n.key));
  for (const s of stages) {
    const available = s.available_parts.map((a) => ({ partTypeId: a.part_type_id, maxCount: a.max_count }));
    const issues = preplacedBoardIssues(layout, { gridCols: s.grid_cols, gridRows: s.grid_rows, parts, available });
    if (issues.length) {
      throw new AppError(
        'VALIDATION',
        `board breaks stage ${s.code}: ${issues[0].code}`,
        'layout',
        undefined,
        'ValidationMessages.boardBreaksStage',
        { stage: s.code },
      );
    }
    const missing = s.events.map((e) => e.target_node_key?.trim() ?? '').find((k) => k !== '' && !keys.has(k));
    if (missing !== undefined) {
      throw new AppError(
        'VALIDATION',
        `stage ${s.code} has an event on a part the board no longer has: ${missing}`,
        'layout',
        undefined,
        'ValidationMessages.boardDropsEventNode',
        { stage: s.code, node: missing },
      );
    }
  }
}
