// Hand-written test data for the drill layout specs (kept in prj/; registered by ./project-tasks.ts).
//
// The generated drill specs leave the layout alone (an optional custom component). The layout
// specs (cypress/e2e/{,api/}drill_layout.cy.ts) need stages the board can actually load
// (lib/puzzle/stage_config.ts): a grid, one part to place, and a pre-placed board with one locked
// part, so a test can see the save hook (lib/puzzle/drill_sync.ts) start the drill from the
// stage's starting board.

import { prisma } from './db-helpers';
import { TEST_CREDENTIALS } from './test-credentials';

/** The pre-placed, locked part of every fixture stage: its layout key (its name on the board). */
export const PREPLACED_KEY = 'src';
/** Names the board shows (palette buttons, node labels). */
export const SOURCE_PART_NAME = 'Test Source';
export const SERVER_PART_NAME = 'Test Server';
/** Grid of every fixture stage. */
export const GRID = { cols: 3, rows: 2 } as const;

async function getTestUser() {
  const testUser = await prisma.user.findUnique({ where: { email: TEST_CREDENTIALS.email } });
  if (!testUser) throw new Error('Test user not found. Make sure db:seed has run first.');
  return testUser;
}

type Who = { creator_id: string; updater_id: string };

async function findOrCreateParts(who: Who) {
  const chapter =
    (await prisma.chapter.findFirst({ where: { sort_order: 9000 } })) ??
    (await prisma.chapter.create({ data: { sort_order: 9000, title: 'Test Chapter', ...who } }));
  const server =
    (await prisma.part_type.findFirst({ where: { code: 'test-server' } })) ??
    (await prisma.part_type.create({
      data: { code: 'test-server', name: SERVER_PART_NAME, role_text: 'Handles requests', behavior_kind: 'processor', ...who },
    }));
  // The source may connect to the server (and nothing else to anything).
  const source =
    (await prisma.part_type.findFirst({ where: { code: 'test-source' } })) ??
    (await prisma.part_type.create({
      data: {
        code: 'test-source', name: SOURCE_PART_NAME, role_text: 'Sends requests', behavior_kind: 'source',
        connectable_to: { connect: { id: server.id } }, ...who,
      },
    }));
  return { chapter, source, server };
}

/**
 * A stage the board can load: GRID, the server part available once, and a pre-placed board
 * holding the source part locked at (0, 0). Idempotent on `code`.
 */
async function findOrCreateStage(code: string, sortOrder: number, who: Who) {
  const existing = await prisma.stage.findUnique({ where: { code } });
  if (existing) return existing;
  const { chapter, source, server } = await findOrCreateParts(who);
  const board = await prisma.board.create({ data: { name: `${code} preplaced`, layout: preplacedLayout(null, source.id), ...who } });
  const stage = await prisma.stage.create({
    data: {
      chapter_id: chapter.id,
      sort_order: sortOrder,
      code,
      title: `${code} title`,
      grid_cols: GRID.cols,
      grid_rows: GRID.rows,
      ticks: 5,
      preplaced_board_id: board.id,
      ...who,
    },
  });
  await prisma.stage_available_part.create({ data: { stage_id: stage.id, part_type_id: server.id, max_count: 1 } });
  return stage;
}

/** The pre-placed board of every fixture stage (stageId null), or the layout the save hook writes for a fresh drill of `stageId`. */
function preplacedLayout(stageId: string | null, sourceId: string): string {
  return JSON.stringify({
    stageId,
    nodes: [{ key: PREPLACED_KEY, partTypeId: sourceId, col: 0, row: 0, locked: true }],
    edges: [],
  });
}

/** What a drill's stage field shows: the relation's labelField, [code, title]. */
const stageLabel = (stage: { code: string; title: string }) => `${stage.code} ${stage.title}`;

/**
 * Two stages to create drills for ('Test Stage A' / 'Test Stage B'), and the part types.
 * `name` is what the drill's stage field shows.
 */
export async function populateDrillLayoutDependencies() {
  const testUser = await getTestUser();
  const who = { creator_id: testUser.id, updater_id: testUser.id };
  const { source, server } = await findOrCreateParts(who);
  const stage = await findOrCreateStage('Test Stage A', 9001, who);
  const stage2 = await findOrCreateStage('Test Stage B', 9002, who);
  return JSON.parse(JSON.stringify({
    source,
    server,
    stage: { ...stage, name: stageLabel(stage) },
    stage2: { ...stage2, name: stageLabel(stage2) },
  }));
}

/**
 * `length` drills of the test user, one per new stage ('Drill Stage 1', 'Drill Stage 2' ...; a
 * player has one drill per stage). Each is stored as the save hook leaves a new drill: the
 * stage's starting layout. Returned rows carry
 * `stage_label`, what the list shows for their stage.
 */
export async function populateDrillLayoutData(length: number) {
  const testUser = await getTestUser();
  const who = { creator_id: testUser.id, updater_id: testUser.id };
  const { source } = await findOrCreateParts(who);
  const first = (await prisma.stage.count({ where: { code: { startsWith: 'Drill Stage ' } } })) + 1;
  const records = [];
  for (let i = first; i < first + length; i++) {
    const stage = await findOrCreateStage(`Drill Stage ${i}`, 9100 + i, who);
    const drill = await prisma.drill.create({
      data: { stage_id: stage.id, layout: preplacedLayout(stage.id, source.id), ...who },
    });
    records.push({ ...drill, stage_label: stageLabel(stage) });
  }
  // Dates as ISO strings, so cy.task can send the rows.
  return JSON.parse(JSON.stringify(records));
}

type SavedNode = { key: string; partTypeId: string; col: number; row: number; locked?: boolean };

/** A drill's saved layout (parsed), and its parts sorted by name. */
export async function readDrillBoard(drillId: string) {
  const draft = await prisma.drill.findUnique({ where: { id: drillId } });
  if (!draft) return null;
  let layout: { nodes?: SavedNode[] } | null = null;
  try {
    layout = JSON.parse(draft.layout);
  } catch {
    layout = null;
  }
  const nodes = (layout?.nodes ?? [])
    .map((n) => ({ name: n.key, part_type_id: n.partTypeId, col: n.col, row: n.row, locked: Boolean(n.locked) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return JSON.parse(JSON.stringify({ stageId: draft.stage_id, layoutText: draft.layout, layout, nodes }));
}

/**
 * For the board specs (cypress/e2e/{,api/}board_layout.cy.ts): the parts, and a stage ('Test
 * Stage A', GRID) whose pre-placed board ('Test Stage A preplaced') holds the source part
 * locked at (0, 0) as PREPLACED_KEY. `withEvent`: the stage also has a failure event on that part.
 */
export async function populateBoardLayoutDependencies(withEvent = false) {
  const testUser = await getTestUser();
  const who = { creator_id: testUser.id, updater_id: testUser.id };
  const { source, server } = await findOrCreateParts(who);
  const stage = await findOrCreateStage('Test Stage A', 9001, who);
  if (withEvent) {
    await prisma.stage_event.create({ data: { stage_id: stage.id, tick: 1, target_node_key: PREPLACED_KEY } });
  }
  const board = await prisma.board.findUniqueOrThrow({ where: { id: stage.preplaced_board_id! } });
  return JSON.parse(JSON.stringify({ source, server, stage, board }));
}

/** A board's saved layout (parsed; null when it is not JSON). */
export async function readBoardLayout(boardId: string) {
  const board = await prisma.board.findUnique({ where: { id: boardId } });
  if (!board) return null;
  try {
    return JSON.parse(board.layout);
  } catch {
    return null;
  }
}
