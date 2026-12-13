// Hand-written test data for the clear record specs (kept in prj/; registered by ./project-tasks.ts).
//
// user_stage_progress has no generated specs (x-generate.test: false): its save check plays a
// clear through again (lib/user_stage_progress/service_validation_custom.ts), so a record needs a
// stage that can really be cleared. This writes demo stage 1-2 (lib/puzzle/demo_stages.ts) under
// its own code, with its parts, and hands back its clearing and failing boards.

import { createId } from '@paralleldrive/cuid2';
import { DEMO_PARTS, DEMO_STAGES, GRID_COLS, GRID_ROWS, TICKS, toLayout } from '../../lib/puzzle/demo_stages';
import { monthlyCost, serializeLayout } from '../../lib/puzzle/layout';
import type { PartInfo } from '../../lib/puzzle/types';
import { apiKeyCreate, prisma } from './db-helpers';
import { TEST_CREDENTIALS } from './test-credentials';

/** The demo stage the fixture copies, and the code the copy gets. */
const SOURCE_STAGE = '1-2';
export const CLEAR_STAGE_CODE = 'Clear Stage 1-2';

async function getTestUser() {
  const testUser = await prisma.user.findUnique({ where: { email: TEST_CREDENTIALS.email } });
  if (!testUser) throw new Error('Test user not found. Make sure db:seed has run first.');
  return testUser;
}

type Who = { creator_id: string; updater_id: string };

/** The demo parts under codes of their own (`clear-<code>`), by demo code. */
async function findOrCreateParts(who: Who): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const part of DEMO_PARTS) {
    const code = `clear-${part.code}`;
    const row =
      (await prisma.part_type.findFirst({ where: { code } })) ??
      (await prisma.part_type.create({
        data: {
          code, name: `Clear ${part.name}`, role_text: part.roleText, behavior_kind: part.behaviorKind,
          behavior_params: JSON.stringify(part.params), monthly_cost: part.monthlyCost, max_outgoing: part.maxOutgoing, ...who,
        },
      }));
    ids.set(part.code, row.id);
  }
  for (const part of DEMO_PARTS) {
    await prisma.part_type.update({
      where: { id: ids.get(part.code)! },
      data: { connectable_to: { set: part.connectsTo.map((c) => ({ id: ids.get(c)! })) } },
    });
  }
  return ids;
}

/**
 * Demo stage 1-2 as CLEAR_STAGE_CODE (idempotent; its drills and clear records are removed, so
 * every test starts without them), with the boards a test saves: `clearing` clears it (`cost` is
 * its monthly cost), `failing` does not. Both are boards for the stage.
 */
export async function populateClearStage() {
  const testUser = await getTestUser();
  const who = { creator_id: testUser.id, updater_id: testUser.id };
  const ids = await findOrCreateParts(who);
  const partId = (code: string) => ids.get(code)!;
  const demo = DEMO_STAGES.find((s) => s.code === SOURCE_STAGE)!;

  let stage = await prisma.stage.findUnique({ where: { code: CLEAR_STAGE_CODE } });
  if (!stage) {
    const chapter =
      (await prisma.chapter.findFirst({ where: { sort_order: 9500 } })) ??
      (await prisma.chapter.create({ data: { sort_order: 9500, title: 'Clear Chapter', ...who } }));
    const board = await prisma.board.create({
      data: { name: `${CLEAR_STAGE_CODE} preplaced`, layout: serializeLayout(toLayout(demo.preplaced, null, partId)), ...who },
    });
    stage = await prisma.stage.create({
      data: {
        chapter_id: chapter.id, sort_order: 9500, code: CLEAR_STAGE_CODE, title: demo.title,
        grid_cols: GRID_COLS, grid_rows: GRID_ROWS, ticks: TICKS,
        traffic_pattern: demo.traffic.pattern, traffic_params: JSON.stringify(demo.traffic.params),
        preplaced_board_id: board.id, status: 'published', ...who,
      },
    });
    await prisma.stage_available_part.createMany({
      data: Object.entries(demo.available).map(([code, max_count]) => ({ stage_id: stage!.id, part_type_id: partId(code), max_count })),
    });
    for (const e of demo.events) {
      await prisma.stage_event.create({
        data: {
          stage_id: stage.id, tick: e.tick, event_type: 'fail',
          target_node_key: e.node ?? null,
          target_part_type_id: e.node ? null : partId(e.part!),
          target_count: e.node ? null : (e.count ?? 1),
          recover_at_tick: e.recoverAt ?? null,
        },
      });
    }
    await prisma.stage_goal.createMany({
      data: demo.goals.map((g) => ({
        stage_id: stage!.id, goal_kind: g.kind,
        numeric_value: g.part ? null : (g.value ?? null),
        target_part_type_id: g.part ? partId(g.part) : null,
      })),
    });
  }

  await prisma.drill.deleteMany({ where: { stage_id: stage.id } });
  await prisma.user_stage_progress.deleteMany({ where: { stage_id: stage.id } });

  const boardOf = (expected: 'clear' | 'fail') =>
    toLayout(demo.checks.find((c) => c.expected === expected)!.board, stage!.id, partId);
  const clearing = boardOf('clear');
  const parts = DEMO_PARTS.map((p) => ({ id: partId(p.code), monthlyCost: p.monthlyCost }) as PartInfo);
  return JSON.parse(JSON.stringify({
    stage,
    label: `${stage.code} ${stage.title}`,
    clearing: serializeLayout(clearing),
    failing: serializeLayout(boardOf('fail')),
    cost: monthlyCost(clearing, parts),
  }));
}

/**
 * An API user with the rights a player has on their first clear: create and update their drill,
 * read the stages, create a clear record (and nothing more on it). Returns the key and the user id.
 */
export async function createPlayerApiUser(label: string) {
  const testUser = await getTestUser();
  const id = createId();
  const apiKey = `test_mk_player_${label}_${id}`;
  const role = await prisma.role.create({ data: { name: `PlayerRole_${label}_${id}`, creator_id: testUser.id, updater_id: testUser.id } });
  const grants: [string, { create?: boolean; read?: boolean; update?: boolean }][] = [
    ['drill', { create: true, read: true, update: true }],
    ['stage', { read: true }],
    ['user_stage_progress', { create: true }],
  ];
  for (const [name, flags] of grants) {
    await prisma.permission.create({
      data: {
        name, role_id: role.id, create: Boolean(flags.create), read: Boolean(flags.read), update: Boolean(flags.update),
        delete: false, import: false, creator_id: testUser.id, updater_id: testUser.id,
      },
    });
  }
  await prisma.user.create({
    data: {
      id, creator_id: id, updater_id: id, email: `player_${label}_${id}@example.com`, name: `Player (${label})`,
      password: 'not_needed', api_keys: apiKeyCreate(apiKey), roles: { connect: [{ id: role.id }] },
    },
  });
  return { apiKey, userId: id };
}

/** The clear records of the stage, oldest first. */
export async function readProgress(stageId: string) {
  const rows = await prisma.user_stage_progress.findMany({ where: { stage_id: stageId }, orderBy: { created_at: 'asc' } });
  return JSON.parse(JSON.stringify(rows));
}

/** A clear record written straight to the database (for the update specs), as the test user. */
export async function populateProgress(stageId: string, data: Record<string, unknown>) {
  const testUser = await getTestUser();
  const row = await prisma.user_stage_progress.create({
    data: { stage_id: stageId, ...data, creator_id: testUser.id, updater_id: testUser.id },
  });
  return JSON.parse(JSON.stringify(row));
}
