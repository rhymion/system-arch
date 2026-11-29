// Custom save-time validation for user_draft (write-once stub, kept in prj/).
//
// The board editor checks the placement rules as the player plays; this runs the same rules
// (lib/puzzle/rules.ts) again on save, so a request that skips the editor (REST API, a
// hand-built form post) cannot store a board that breaks them.
//
// A layout for another stage than the draft's, an empty one, or text that is not a layout at all
// is not checked here: the save hook gives the draft's board the stage's pre-placed parts
// (lib/puzzle/board_sync.ts). Unreadable text is kept as typed, so the editor can say so.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { parseLayout } from '@/lib/puzzle/layout';
import { validateLayout } from '@/lib/puzzle/rules';
import { throwRuleIssue } from '@/lib/puzzle/rule_errors';
import { loadStageConfig } from '@/lib/puzzle/stage_config';

type Tx = Pick<PrismaClient, 'stage' | 'part_type'>;

export async function validateCustomRules(
  tx: unknown,
  data: Record<string, unknown>,
  _currentId: string | null,
  _prevRow: Record<string, unknown> | null,
  _actorId: string,
): Promise<void> {
  const text = typeof data.layout === 'string' ? data.layout : '';
  const layout = parseLayout(text);
  // Unreadable text puts nothing on the board: the board gets the stage's pre-placed parts, so
  // nothing that breaks the rules is ever stored as board rows.
  if (layout === null) return;
  const stageId = typeof data.stage_id === 'string' ? data.stage_id : null;
  if (!stageId || layout.stageId !== stageId) return;

  const config = await loadStageConfig(tx as Tx, stageId);
  if (!config) return; // the generated FK check reports a missing stage
  const issues = validateLayout(layout, config);
  if (issues.length) throwRuleIssue(issues[0], 'layout');
}
