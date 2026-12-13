// Server side: decide whether a board clears its stage. Shared by the clear recording of a drill
// save (progress.ts) and the save check of user_stage_progress
// (lib/user_stage_progress/service_validation_custom.ts), so a clear record holds only a clear the
// server has played through itself, whatever path wrote it.
//
// A board clears its stage when it is a board for that stage, follows the placement rules
// (rules.ts) and meets every goal in the simulation (simulate.ts). A stage without goals cannot
// be cleared.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { monthlyCost, parseLayout, serializeLayout } from './layout';
import { validateLayout } from './rules';
import { simulate } from './simulate';
import { loadStageConfig } from './stage_config';

type Db = Pick<PrismaClient, 'stage' | 'part_type'>;

export type Clear = {
  /** The board, as serializeLayout() writes it. */
  layoutText: string;
  /** Monthly cost of the board. */
  cost: number;
  /** The stage's revision the board was played on. */
  revision: number;
};

/** The clear the board makes on the stage, or null when it does not clear it. */
export async function evaluateClear(db: Db, stageId: string, layoutText: string | null): Promise<Clear | null> {
  const layout = parseLayout(layoutText);
  if (!layout || layout.stageId !== stageId) return null;
  const config = await loadStageConfig(db, stageId);
  if (!config || config.goals.length === 0) return null;
  if (validateLayout(layout, config).length) return null;
  if (!simulate(layout, config).cleared) return null;
  const stage = await db.stage.findUnique({ where: { id: stageId }, select: { revision: true } });
  if (!stage) return null;
  return { layoutText: serializeLayout(layout), cost: monthlyCost(layout, config.parts), revision: stage.revision };
}
