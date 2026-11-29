// Custom save-time validation for stage_check (write-once stub, kept in prj/).
//
// A check board is a board a player could make: it must pass every placement rule of its stage
// that the board editor checks (grid, allowed parts and their numbers, the stage's fixed
// pre-placed parts, connections, outgoing lines, loops). Otherwise "this board clears / does not
// clear the stage" would test a board no player can build. See lib/puzzle/stage_boards.ts.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';
import { loadBoardLayout, stageBoardIssues } from '@/lib/puzzle/stage_boards';
import { loadStageConfig } from '@/lib/puzzle/stage_config';

type Tx = Pick<PrismaClient, 'stage' | 'part_type' | 'board' | 'board_node' | 'board_edge'>;

export async function validateCustomRules(
  rawTx: unknown,
  data: Record<string, unknown>,
  _currentId: string | null,
  _prevRow: Record<string, unknown> | null,
  _actorId: string,
): Promise<void> {
  const tx = rawTx as Tx;
  const stageId = typeof data.stage_id === 'string' ? data.stage_id : null;
  const boardId = typeof data.board_id === 'string' ? data.board_id : null;
  if (!stageId || !boardId) return; // the generated required-field checks report these

  const { layout } = await loadBoardLayout(tx, boardId);
  const config = await loadStageConfig(tx, stageId, layout.nodes.map((n) => n.partTypeId));
  if (!config) return; // the generated FK check reports a missing stage
  const issues = stageBoardIssues(layout, config, 'check');
  if (issues.length) throwRuleIssue(issues[0], 'board_id');
}
