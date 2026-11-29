// Demo data for the architecture puzzle (spec/architecture-puzzle-er.md).
//
// Usage (after db:seed-baseline, which creates the tenant, the admin and the
// Administrator / Creator roles this script builds on):
//   npm --prefix app-generator run db:seed-demo
//
// What it writes:
//   - permissions for the puzzle entities: Administrator (everything), an
//     "編集者" role (parts / chapters / stages / boards), a "プレイヤー" role
//     (read the content, create own progress / drafts / boards) and Creator
//     (read / update / delete the rows a user created);
//   - two demo users: editor@example.com and player@example.com (password123);
//   - 7 parts, 3 chapters, 6 stages with boards, events, goals, explanation
//     cards, quizzes and check boards;
//   - one cleared stage and one draft for the demo player.
//
// Idempotent: every row is found by its natural key (part code, chapter
// sort_order, stage code, board name, user email) and updated in place; the
// children of a demo stage / board are replaced on each run. Rows that are not
// part of the demo are never touched.
//
// Refuses to run with NODE_ENV=production: the demo users have a well-known
// password.
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
loadEnvConfig(path.resolve(process.cwd()), process.env.NODE_ENV !== 'production');
import { PrismaClient } from '@/app/generated/prisma/client';
import type {
  BehaviorKind,
  BoardKind,
  GoalKind,
  StageCheckExpected,
  TrafficPatternKind,
} from '@/app/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { hashPassword } from '../lib/auth/bcrypt-cost';
import { pinSslModeVerifyFull } from '../lib/db-url';

if (process.env.NODE_ENV === 'production') {
  throw new Error('seed-demo: refusing to run with NODE_ENV=production (demo users have a well-known password).');
}

const rawConnectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!rawConnectionString) {
  throw new Error(
    'DATABASE_URL is required. Set NODE_ENV=test for test defaults, or create .env.local for local secrets.'
  );
}
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: pinSslModeVerifyFull(rawConnectionString) }),
});

const DEMO_PASSWORD = 'password123';

// ── Permissions ──────────────────────────────────────────────────────────────

const CONTENT_ENTITIES = ['part_type', 'chapter', 'stage', 'explanation_card', 'quiz', 'stage_check'];
const BOARD_ENTITIES = ['board', 'board_node', 'board_edge'];
const PLAYER_ENTITIES = ['user_stage_progress', 'user_draft'];
const ALL_PUZZLE_ENTITIES = [...CONTENT_ENTITIES, ...BOARD_ENTITIES, ...PLAYER_ENTITIES];

type Flags = { create: boolean; read: boolean; update: boolean; delete: boolean; import?: boolean };
const FULL: Flags = { create: true, read: true, update: true, delete: true, import: true };
const READ: Flags = { create: false, read: true, update: false, delete: false };
const CREATE_READ: Flags = { create: true, read: true, update: false, delete: false };
const CREATE_ONLY: Flags = { create: true, read: false, update: false, delete: false };
const OWN_ROWS: Flags = { create: false, read: true, update: true, delete: true };

async function findOrCreateRole(name: string, description: string, actorId: string) {
  const existing = await prisma.role.findFirst({ where: { name } });
  if (existing) return existing;
  return prisma.role.create({ data: { name, description, creator_id: actorId, updater_id: actorId } });
}

async function grant(roleId: string, entity: string, flags: Flags, actorId: string) {
  const data = {
    create: flags.create,
    read: flags.read,
    update: flags.update,
    delete: flags.delete,
    import: flags.import ?? false,
  };
  await prisma.permission.upsert({
    where: { name_role_id: { name: entity, role_id: roleId } },
    update: { ...data, updater_id: actorId },
    create: { name: entity, role_id: roleId, ...data, creator_id: actorId, updater_id: actorId },
  });
}

async function seedRoles(actorId: string) {
  const adminRole = await prisma.role.findFirst({ where: { name: 'Administrator' } });
  const creatorRole = await prisma.role.findFirst({ where: { name: 'Creator' } });
  if (!adminRole || !creatorRole) {
    throw new Error('seed-demo: Administrator / Creator roles are missing. Run db:seed-baseline first.');
  }
  const editorRole = await findOrCreateRole('編集者', '部品・章・ステージ・盤面を編集できる', actorId);
  const playerRole = await findOrCreateRole('プレイヤー', 'ステージを遊び、自分の記録を残す', actorId);

  for (const entity of ALL_PUZZLE_ENTITIES) {
    await grant(adminRole.id, entity, FULL, actorId);
  }
  for (const entity of [...CONTENT_ENTITIES, ...BOARD_ENTITIES]) {
    await grant(editorRole.id, entity, FULL, actorId);
  }
  for (const entity of PLAYER_ENTITIES) {
    await grant(editorRole.id, entity, READ, actorId);
  }
  for (const entity of CONTENT_ENTITIES) {
    await grant(playerRole.id, entity, READ, actorId);
  }
  // Players read pre-placed boards and create their own draft / cleared boards.
  for (const entity of BOARD_ENTITIES) {
    await grant(playerRole.id, entity, CREATE_READ, actorId);
  }
  for (const entity of PLAYER_ENTITIES) {
    await grant(playerRole.id, entity, CREATE_ONLY, actorId);
  }
  // Creator: every user reads / updates / deletes the rows they created.
  for (const entity of [...BOARD_ENTITIES, ...PLAYER_ENTITIES]) {
    await grant(creatorRole.id, entity, OWN_ROWS, actorId);
  }
  return { editorRole, playerRole };
}

// ── Users ────────────────────────────────────────────────────────────────────

async function upsertDemoUser(email: string, name: string, roleId: string, actorId: string) {
  const password = await hashPassword(DEMO_PASSWORD);
  return prisma.user.upsert({
    where: { email },
    update: { name, roles: { connect: { id: roleId } }, updater_id: actorId },
    create: {
      email,
      name,
      password,
      creator_id: actorId,
      updater_id: actorId,
      roles: { connect: { id: roleId } },
    },
  });
}

// ── Parts ────────────────────────────────────────────────────────────────────

type PartDef = {
  code: string;
  name: string;
  role_text: string;
  behavior_kind: BehaviorKind;
  params: Record<string, number>;
  monthly_cost: number;
  max_outgoing: number | null;
  examples: string[];
  connectsTo: string[];
};

const PARTS: PartDef[] = [
  {
    code: 'client', name: 'クライアント', role_text: 'リクエストを送ってくる利用者',
    behavior_kind: 'source', params: {}, monthly_cost: 0, max_outgoing: 1,
    examples: ['ブラウザ', 'スマホアプリ'], connectsTo: ['load_balancer', 'webserver', 'cache'],
  },
  {
    code: 'load_balancer', name: 'ロードバランサー', role_text: 'リクエストを複数のサーバーに振り分ける',
    behavior_kind: 'balancer', params: { capacity: 1000 }, monthly_cost: 3000, max_outgoing: null,
    examples: ['ALB', 'Cloud Load Balancing', 'nginx'], connectsTo: ['webserver'],
  },
  {
    code: 'webserver', name: 'Webサーバー', role_text: 'リクエストを処理して応答を返す',
    behavior_kind: 'processor', params: { capacity: 100 }, monthly_cost: 5000, max_outgoing: 3,
    examples: ['EC2', 'Cloud Run', 'App Service'], connectsTo: ['cache', 'queue', 'database'],
  },
  {
    code: 'cache', name: 'キャッシュ', role_text: 'よく使う結果を覚えておき、後ろへの負荷を減らす',
    behavior_kind: 'cache', params: { capacity: 500, hitRate: 0.6 }, monthly_cost: 4000, max_outgoing: 1,
    examples: ['ElastiCache', 'Memorystore', 'Redis'], connectsTo: ['webserver', 'database'],
  },
  {
    code: 'queue', name: 'キュー', role_text: 'リクエストをためておき、後ろのペースで流す',
    behavior_kind: 'queue', params: { capacity: 200, bufferSize: 1000 }, monthly_cost: 2000, max_outgoing: 1,
    examples: ['SQS', 'Pub/Sub', 'RabbitMQ'], connectsTo: ['database'],
  },
  {
    code: 'database', name: 'データベース', role_text: 'データを保存し、問い合わせに答える',
    behavior_kind: 'processor', params: { capacity: 150 }, monthly_cost: 8000, max_outgoing: 0,
    examples: ['RDS', 'Cloud SQL', 'PostgreSQL'], connectsTo: [],
  },
];

async function seedParts(actorId: string): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const part of PARTS) {
    const data = {
      name: part.name,
      role_text: part.role_text,
      behavior_kind: part.behavior_kind,
      behavior_params: JSON.stringify(part.params),
      monthly_cost: part.monthly_cost,
      max_outgoing: part.max_outgoing,
      updater_id: actorId,
    };
    // part_type.code is not unique in the DB (see prisma/schema.prisma), so find-then-write.
    const existing = await prisma.part_type.findFirst({ where: { code: part.code }, orderBy: { created_at: 'asc' } });
    const row = existing
      ? await prisma.part_type.update({ where: { id: existing.id }, data })
      : await prisma.part_type.create({ data: { ...data, code: part.code, creator_id: actorId } });
    ids.set(part.code, row.id);

    await prisma.part_type_real_example.deleteMany({ where: { part_type_id: row.id } });
    await prisma.part_type_real_example.createMany({
      data: part.examples.map((label, i) => ({ part_type_id: row.id, label, sort_order: i + 1 })),
    });
  }
  // Connection rules need every part to exist first.
  for (const part of PARTS) {
    await prisma.part_type.update({
      where: { id: ids.get(part.code)! },
      data: { connectable_to: { set: part.connectsTo.map((code) => ({ id: ids.get(code)! })) } },
    });
  }
  return ids;
}

// ── Boards ───────────────────────────────────────────────────────────────────

type NodeDef = { name: string; part: string; col: number; row: number; locked?: boolean };
type BoardDef = { name: string; kind: BoardKind; nodes: NodeDef[]; edges: [string, string][] };

/** Find (by name + kind) or create a board, then replace its nodes and edges. Returns node ids by name. */
async function writeBoard(def: BoardDef, parts: Map<string, string>, actorId: string) {
  const existing = await prisma.board.findFirst({ where: { name: def.name, kind: def.kind, creator_id: actorId } });
  const board = existing
    ? await prisma.board.update({ where: { id: existing.id }, data: { updater_id: actorId } })
    : await prisma.board.create({ data: { name: def.name, kind: def.kind, creator_id: actorId, updater_id: actorId } });

  // Edges cascade with their nodes; a stage_event naming a node must be removed first (onDelete: Restrict).
  await prisma.stage_event.deleteMany({ where: { target_node: { board_id: board.id } } });
  await prisma.board_node.deleteMany({ where: { board_id: board.id } });

  const nodeIds = new Map<string, string>();
  for (const node of def.nodes) {
    const created = await prisma.board_node.create({
      data: {
        board_id: board.id,
        part_type_id: parts.get(node.part)!,
        name: node.name,
        col: node.col,
        row: node.row,
        locked: node.locked ?? false,
        creator_id: actorId,
        updater_id: actorId,
      },
    });
    nodeIds.set(node.name, created.id);
  }
  for (const [from, to] of def.edges) {
    await prisma.board_edge.create({
      data: {
        board_id: board.id,
        from_node_id: nodeIds.get(from)!,
        to_node_id: nodeIds.get(to)!,
        creator_id: actorId,
        updater_id: actorId,
      },
    });
  }
  return { board, nodeIds };
}

// ── Chapters and stages ──────────────────────────────────────────────────────

const CHAPTERS = [
  { sort_order: 1, title: 'はじめての構成', description: 'Webサーバーとデータベースをつなぎ、リクエストが届く道を作る。' },
  { sort_order: 2, title: '負荷に耐える', description: '振り分け・キャッシュ・キューで、増えたリクエストをさばく。' },
  { sort_order: 3, title: '障害に備える', description: '部品が落ちてもサービスを止めない構成を考える。' },
];

type StageDef = {
  chapter: number;
  sort_order: number;
  code: string;
  title: string;
  story: string;
  grid: [number, number];
  ticks: number;
  traffic_pattern: TrafficPatternKind;
  traffic_params: Record<string, number>;
  unlock: string | null;
  preplaced: Omit<BoardDef, 'name' | 'kind'>;
  available: [string, number][];
  events?: { tick: number; node?: string; part?: string; count?: number; recover_at_tick?: number }[];
  goals: { kind: GoalKind; value?: number; part?: string }[];
  card: { title: string; content: string };
  quiz?: { question: string; explanation: string; choices: [string, boolean][] };
  checks?: { expected: StageCheckExpected; note: string; board: Omit<BoardDef, 'name' | 'kind'> }[];
};

const CLIENT: NodeDef = { name: 'client', part: 'client', col: 0, row: 1, locked: true };

const STAGES: StageDef[] = [
  {
    chapter: 1, sort_order: 1, code: '1-1', title: 'リクエストを受け止める',
    story: 'お店のサイトを公開したい。まずはリクエストを処理するWebサーバーを1台置こう。',
    grid: [5, 3], ticks: 60, traffic_pattern: 'constant', traffic_params: { rps: 50 },
    unlock: 'webserver',
    preplaced: { nodes: [CLIENT], edges: [] },
    available: [['client', 1], ['webserver', 1]],
    goals: [{ kind: 'success_rate', value: 95 }],
    card: {
      title: 'Webサーバー',
      content: 'Webサーバーはリクエストを受け取り、処理して応答を返す。1台がさばける量（capacity）を超えると、あふれた分は失敗する。',
    },
    quiz: {
      question: 'Webサーバーの capacity が 100 rps のとき、150 rps が来たらどうなる？',
      explanation: 'さばけるのは 100 rps まで。残りの 50 rps は失敗として数えられる。',
      choices: [['50 rps 分が失敗する', true], ['すべて成功する', false], ['すべて失敗する', false]],
    },
    checks: [
      {
        expected: 'clear', note: 'Webサーバーにつなげばクリア',
        board: { nodes: [CLIENT, { name: 'web-1', part: 'webserver', col: 2, row: 1 }], edges: [['client', 'web-1']] },
      },
      { expected: 'fail', note: '何もつながなければ失敗', board: { nodes: [CLIENT], edges: [] } },
    ],
  },
  {
    chapter: 1, sort_order: 2, code: '1-2', title: 'データを保存する',
    story: '注文を記録したい。Webサーバーの後ろにデータベースを置いて、注文が保存されるようにしよう。',
    grid: [6, 3], ticks: 60, traffic_pattern: 'constant', traffic_params: { rps: 60 },
    unlock: 'database',
    preplaced: { nodes: [CLIENT], edges: [] },
    available: [['client', 1], ['webserver', 1], ['database', 1]],
    goals: [{ kind: 'success_rate', value: 95 }, { kind: 'require_reach', part: 'database' }],
    card: {
      title: 'データベース',
      content: 'データベースはデータを保存し、問い合わせに答える。Webサーバーが受けたリクエストのうち、保存や検索が必要なものがここまで届く。',
    },
    checks: [
      {
        expected: 'clear', note: 'client → web → db',
        board: {
          nodes: [CLIENT, { name: 'web-1', part: 'webserver', col: 2, row: 1 }, { name: 'db', part: 'database', col: 4, row: 1 }],
          edges: [['client', 'web-1'], ['web-1', 'db']],
        },
      },
    ],
  },
  {
    chapter: 2, sort_order: 1, code: '2-1', title: 'サーバーを増やす',
    story: 'セールで利用者が増えた。1台では足りない。ロードバランサーで複数のWebサーバーに振り分けよう。',
    grid: [6, 4], ticks: 60, traffic_pattern: 'constant', traffic_params: { rps: 250 },
    unlock: 'load_balancer',
    preplaced: {
      nodes: [CLIENT, { name: 'db', part: 'database', col: 5, row: 1, locked: true }],
      edges: [],
    },
    available: [['client', 1], ['load_balancer', 1], ['webserver', 3], ['database', 1]],
    goals: [{ kind: 'success_rate', value: 95 }, { kind: 'max_monthly_cost', value: 30000 }],
    card: {
      title: 'ロードバランサー',
      content: 'ロードバランサーはリクエストを後ろの複数のサーバーに分ける。サーバーを足すだけで、さばける量を増やせる（水平スケール）。',
    },
    quiz: {
      question: '250 rps を capacity 100 のWebサーバーでさばくには、最低何台必要？',
      explanation: '100 × 3 = 300 ≥ 250 なので 3 台。2 台では 200 rps までしかさばけない。',
      choices: [['2台', false], ['3台', true], ['5台', false]],
    },
  },
  {
    chapter: 2, sort_order: 2, code: '2-2', title: 'キャッシュで軽くする',
    story: '同じ商品ページばかり見られている。キャッシュで答えを覚えておき、データベースの負荷を減らそう。',
    grid: [7, 4], ticks: 80, traffic_pattern: 'spike',
    traffic_params: { baseRps: 100, peakRps: 300, startTick: 30, durationTicks: 20 },
    unlock: 'cache',
    preplaced: { nodes: [CLIENT], edges: [] },
    available: [['client', 1], ['load_balancer', 1], ['webserver', 2], ['cache', 1], ['database', 1]],
    goals: [{ kind: 'success_rate', value: 90 }, { kind: 'require_reach', part: 'database' }],
    card: {
      title: 'キャッシュ',
      content: 'キャッシュは一度返した結果を覚えておく。当たった分（hitRate）は後ろの部品に行かずに返せるので、後ろの負荷が下がる。',
    },
  },
  {
    chapter: 2, sort_order: 3, code: '2-3', title: 'キューでならす',
    story: '注文が一気に来るとデータベースが追いつかない。キューにためて、データベースのペースで書き込もう。',
    grid: [7, 4], ticks: 80, traffic_pattern: 'spike',
    traffic_params: { baseRps: 80, peakRps: 400, startTick: 20, durationTicks: 10 },
    unlock: 'queue',
    preplaced: {
      nodes: [CLIENT, { name: 'db', part: 'database', col: 6, row: 1, locked: true }],
      edges: [],
    },
    available: [['client', 1], ['load_balancer', 1], ['webserver', 3], ['queue', 1], ['database', 1]],
    goals: [{ kind: 'success_rate', value: 90 }, { kind: 'require_reach', part: 'database' }],
    card: {
      title: 'キュー',
      content: 'キューは来たリクエストをためておき、後ろがさばける速さで流す。一時的な山（スパイク）を、時間をずらしてさばける。',
    },
  },
  {
    chapter: 3, sort_order: 1, code: '3-1', title: '1台落ちても止めない',
    story: 'Webサーバーの1台が突然止まった。それでもサービスを続けられる構成にしよう。',
    grid: [7, 4], ticks: 80, traffic_pattern: 'constant', traffic_params: { rps: 150 },
    unlock: null,
    preplaced: {
      nodes: [
        CLIENT,
        { name: 'lb', part: 'load_balancer', col: 1, row: 1, locked: true },
        { name: 'web-1', part: 'webserver', col: 3, row: 0, locked: true },
        { name: 'web-2', part: 'webserver', col: 3, row: 2 },
        { name: 'db', part: 'database', col: 5, row: 1, locked: true },
      ],
      edges: [['client', 'lb'], ['lb', 'web-1'], ['lb', 'web-2'], ['web-1', 'db'], ['web-2', 'db']],
    },
    available: [['client', 1], ['load_balancer', 1], ['webserver', 4], ['cache', 1], ['database', 1]],
    events: [{ tick: 30, node: 'web-1' }],
    goals: [{ kind: 'success_rate_after_event', value: 90 }],
    card: {
      title: '冗長化',
      content: '同じ役割の部品を複数並べておくと、1台が落ちても残りで動き続けられる。落ちた分を残りでさばけるだけの余裕を持たせるのがポイント。',
    },
    quiz: {
      question: '150 rps を capacity 100 のWebサーバーでさばく。1台落ちても成功率を保つには何台並べる？',
      explanation: '1台落ちた後に 150 rps をさばくには 2 台（200 rps）残っている必要がある。だから 3 台。',
      choices: [['2台', false], ['3台', true], ['4台', false]],
    },
  },
];

async function seedStages(parts: Map<string, string>, actorId: string) {
  const chapterIds = new Map<number, string>();
  for (const c of CHAPTERS) {
    const row = await prisma.chapter.upsert({
      where: { sort_order: c.sort_order },
      update: { title: c.title, description: c.description, updater_id: actorId },
      create: { ...c, creator_id: actorId, updater_id: actorId },
    });
    chapterIds.set(c.sort_order, row.id);
  }

  const stageIds = new Map<string, string>();
  for (const s of STAGES) {
    const { board: preplaced, nodeIds } = await writeBoard(
      { name: `${s.code} 初期配置`, kind: 'preplaced', ...s.preplaced },
      parts,
      actorId,
    );
    const data = {
      chapter_id: chapterIds.get(s.chapter)!,
      sort_order: s.sort_order,
      title: s.title,
      story: s.story,
      grid_cols: s.grid[0],
      grid_rows: s.grid[1],
      ticks: s.ticks,
      traffic_pattern: s.traffic_pattern,
      traffic_params: JSON.stringify(s.traffic_params),
      unlock_part_type_id: s.unlock ? parts.get(s.unlock)! : null,
      preplaced_board_id: preplaced.id,
      status: 'published' as const,
      updater_id: actorId,
    };
    const stage = await prisma.stage.upsert({
      where: { code: s.code },
      update: data,
      create: { ...data, code: s.code, revision: 1, creator_id: actorId },
    });
    stageIds.set(s.code, stage.id);

    await prisma.stage_available_part.deleteMany({ where: { stage_id: stage.id } });
    await prisma.stage_available_part.createMany({
      data: s.available.map(([code, max_count]) => ({ stage_id: stage.id, part_type_id: parts.get(code)!, max_count })),
    });

    await prisma.stage_event.deleteMany({ where: { stage_id: stage.id } });
    for (const e of s.events ?? []) {
      await prisma.stage_event.create({
        data: {
          stage_id: stage.id,
          tick: e.tick,
          event_type: 'fail',
          // Either a named pre-placed node or a part type + count, never both.
          target_node_id: e.node ? nodeIds.get(e.node)! : null,
          target_part_type_id: e.node ? null : parts.get(e.part!)!,
          target_count: e.node ? null : (e.count ?? 1),
          recover_at_tick: e.recover_at_tick ?? null,
        },
      });
    }

    await prisma.stage_goal.deleteMany({ where: { stage_id: stage.id } });
    await prisma.stage_goal.createMany({
      data: s.goals.map((g) => ({
        stage_id: stage.id,
        goal_kind: g.kind,
        numeric_value: g.part ? null : g.value,
        target_part_type_id: g.part ? parts.get(g.part)! : null,
      })),
    });

    await prisma.explanation_card.upsert({
      where: { stage_id: stage.id },
      update: { ...s.card, updater_id: actorId },
      create: { ...s.card, stage_id: stage.id, creator_id: actorId, updater_id: actorId },
    });

    if (s.quiz) {
      const quiz = await prisma.quiz.upsert({
        where: { stage_id: stage.id },
        update: { question: s.quiz.question, explanation: s.quiz.explanation, updater_id: actorId },
        create: {
          stage_id: stage.id,
          question: s.quiz.question,
          explanation: s.quiz.explanation,
          creator_id: actorId,
          updater_id: actorId,
        },
      });
      await prisma.quiz_choice.deleteMany({ where: { quiz_id: quiz.id } });
      await prisma.quiz_choice.createMany({
        data: s.quiz.choices.map(([text, is_correct], i) => ({ quiz_id: quiz.id, sort_order: i + 1, text, is_correct })),
      });
    } else {
      await prisma.quiz.deleteMany({ where: { stage_id: stage.id } });
    }

    // Check boards: drop the old checks (and their boards), then write the current ones.
    const oldChecks = await prisma.stage_check.findMany({ where: { stage_id: stage.id }, select: { id: true, board_id: true } });
    await prisma.stage_check.deleteMany({ where: { stage_id: stage.id } });
    await prisma.board.deleteMany({ where: { id: { in: oldChecks.map((c) => c.board_id) } } });
    for (const [i, check] of (s.checks ?? []).entries()) {
      const { board } = await writeBoard(
        { name: `${s.code} 検証 ${i + 1}（${check.expected}）`, kind: 'check', ...check.board },
        parts,
        actorId,
      );
      await prisma.stage_check.create({
        data: {
          stage_id: stage.id,
          board_id: board.id,
          expected: check.expected,
          note: check.note,
          creator_id: actorId,
          updater_id: actorId,
        },
      });
    }
  }
  return stageIds;
}

// ── Player records ───────────────────────────────────────────────────────────

async function seedPlayerRecords(playerId: string, parts: Map<string, string>, stages: Map<string, string>) {
  const now = new Date();
  const earlier = new Date(now.getTime() - 60 * 60 * 1000);

  // 1-1: cleared with one webserver.
  const { board: cleared } = await writeBoard(
    {
      name: '1-1 クリア時の構成（player）',
      kind: 'cleared',
      nodes: [CLIENT, { name: 'web-1', part: 'webserver', col: 2, row: 1 }],
      edges: [['client', 'web-1']],
    },
    parts,
    playerId,
  );
  const stage11 = stages.get('1-1')!;
  const progress = {
    card_seen_at: earlier,
    cleared_at: now,
    best_cost: PARTS.find((p) => p.code === 'webserver')!.monthly_cost,
    cleared_stage_revision: 1,
    cleared_board_id: cleared.id,
    updater_id: playerId,
  };
  await prisma.user_stage_progress.upsert({
    where: { creator_id_stage_id: { creator_id: playerId, stage_id: stage11 } },
    update: progress,
    create: { ...progress, stage_id: stage11, creator_id: playerId },
  });

  // 1-2: card seen, a half-built draft.
  const stage12 = stages.get('1-2')!;
  await prisma.user_stage_progress.upsert({
    where: { creator_id_stage_id: { creator_id: playerId, stage_id: stage12 } },
    update: { card_seen_at: now, updater_id: playerId },
    create: { stage_id: stage12, card_seen_at: now, creator_id: playerId, updater_id: playerId },
  });
  const { board: draft } = await writeBoard(
    {
      name: '1-2 下書き（player）',
      kind: 'draft',
      nodes: [CLIENT, { name: 'web-1', part: 'webserver', col: 2, row: 1 }],
      edges: [['client', 'web-1']],
    },
    parts,
    playerId,
  );
  await prisma.user_draft.upsert({
    where: { creator_id_stage_id: { creator_id: playerId, stage_id: stage12 } },
    update: { board_id: draft.id, updater_id: playerId },
    create: { stage_id: stage12, board_id: draft.id, creator_id: playerId, updater_id: playerId },
  });
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
  const admin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!admin) {
    throw new Error(`seed-demo: admin user ${adminEmail} not found. Run db:seed-baseline first.`);
  }

  console.log('Seeding puzzle roles and permissions...');
  const { editorRole, playerRole } = await seedRoles(admin.id);

  console.log('Seeding demo users...');
  await upsertDemoUser('editor@example.com', 'デモ編集者', editorRole.id, admin.id);
  const player = await upsertDemoUser('player@example.com', 'デモプレイヤー', playerRole.id, admin.id);

  console.log('Seeding parts...');
  const parts = await seedParts(admin.id);

  console.log('Seeding chapters and stages...');
  const stages = await seedStages(parts, admin.id);

  console.log('Seeding player records...');
  await seedPlayerRecords(player.id, parts, stages);

  console.log(`Demo data ready: ${PARTS.length} parts, ${CHAPTERS.length} chapters, ${STAGES.length} stages.`);
  console.log(`Demo users: editor@example.com / player@example.com (password: ${DEMO_PASSWORD})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
