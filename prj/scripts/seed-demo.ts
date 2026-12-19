// Demo data for the architecture puzzle (spec/requirements.md, spec/architecture-puzzle-er.md).
//
// Usage (after db:seed-baseline, which creates the tenant, the admin and the
// Administrator / Creator roles this script builds on):
//   npm --prefix app-generator run db:seed-demo
//
// What it writes:
//   - permissions for the puzzle entities: Administrator (everything), an
//     "編集者" role (parts / chapters / stages / pre-placed boards), a "プレイヤー" role
//     (read the content and the pre-placed boards, create own drills and clear records) and
//     Creator (read / update / delete the drills a user created, read / update their own clear
//     records). A clear is recorded by the drill save (lib/puzzle/progress.ts); the record's save
//     check plays the board through again, so no path stores a clear that was not made;
//   - two demo users: editor@example.com and player@example.com (password123);
//   - the parts of requirements §5 and the 3 chapters / 10 stages of requirements §9, with
//     pre-placed boards, failure events, goals, unlock cards and quizzes. The content itself
//     lives in lib/puzzle/demo_stages.ts, whose check configurations (one that clears and one
//     that does not, per stage) lib/puzzle/demo_stages.test.ts runs through the simulation;
//   - one cleared stage and one drill for the demo player.
//
// Idempotent: every row is found by its natural key (part code, chapter
// sort_order, stage code, board name, user email) and updated in place; the
// children of a demo stage are replaced on each run. Rows that are not
// part of the demo are never touched, except demo rows an earlier version of this
// script wrote (OBSOLETE_PART_CODES, stages missing from DEMO_STAGES are left alone).
//
// Refuses to run with NODE_ENV=production: the demo users have a well-known
// password.
import path from 'node:path';
import { loadEnvConfig } from '@next/env';
loadEnvConfig(path.resolve(process.cwd()), process.env.NODE_ENV !== 'production');
import { PrismaClient } from '@/app/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { createId } from '@paralleldrive/cuid2';
import { hashPassword } from '../lib/auth/bcrypt-cost';
import { pinSslModeVerifyFull } from '../lib/db-url';
import { DEMO_CHAPTERS, DEMO_PARTS, DEMO_STAGES, GRID_COLS, GRID_ROWS, TICKS, toLayout } from '../lib/puzzle/demo_stages';
import type { DemoStage } from '../lib/puzzle/demo_stages';
import { serializeLayout } from '../lib/puzzle/layout';
import type { Layout } from '../lib/puzzle/types';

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
/** Part codes an earlier version of this script seeded; removed when nothing uses them any more. */
const OBSOLETE_PART_CODES = ['client'];

// ── Permissions ──────────────────────────────────────────────────────────────

const CONTENT_ENTITIES = ['part_type', 'chapter', 'stage', 'explanation_card', 'quiz'];
const BOARD_ENTITIES = ['board'];
const PLAYER_ENTITIES = ['user_stage_progress', 'drill'];
const ALL_PUZZLE_ENTITIES = [...CONTENT_ENTITIES, ...BOARD_ENTITIES, ...PLAYER_ENTITIES];

type Flags = { create: boolean; read: boolean; update: boolean; delete: boolean; import?: boolean };
const FULL: Flags = { create: true, read: true, update: true, delete: true, import: true };
const READ: Flags = { create: false, read: true, update: false, delete: false };
const CREATE_ONLY: Flags = { create: true, read: false, update: false, delete: false };
const OWN_ROWS: Flags = { create: false, read: true, update: true, delete: true };
const READ_UPDATE: Flags = { create: false, read: true, update: true, delete: false };
const NONE: Flags = { create: false, read: false, update: false, delete: false };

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
  // Players read the pre-placed boards and create their own drills and clear records. A clear is
  // recorded by the drill save (lib/puzzle/progress.ts) through the checked entry points, as the
  // player, so the player needs create here; the record's save check
  // (lib/user_stage_progress/service_validation_custom.ts) keeps every stored clear genuine. The
  // board create an earlier version of this script gave is taken back.
  for (const entity of BOARD_ENTITIES) {
    await grant(playerRole.id, entity, READ, actorId);
  }
  await grant(playerRole.id, 'drill', CREATE_ONLY, actorId);
  await grant(playerRole.id, 'user_stage_progress', CREATE_ONLY, actorId);
  // Creator: every user reads / updates / deletes the drills they created, and reads / updates
  // their own clear records (a better clear, the card seen). Pre-placed boards are the editors'.
  await grant(creatorRole.id, 'drill', OWN_ROWS, actorId);
  await grant(creatorRole.id, 'user_stage_progress', READ_UPDATE, actorId);
  for (const entity of BOARD_ENTITIES) {
    await grant(creatorRole.id, entity, NONE, actorId);
  }
  return { editorRole, playerRole };
}

// ── Users ────────────────────────────────────────────────────────────────────

async function upsertDemoUser(email: string, name: string, roleId: string, actorId: string) {
  const password = await hashPassword(DEMO_PASSWORD);
  // A user row is its own creator: the settings page (x-self-only) shows a user only the row whose
  // creator_id is theirs. The update repairs demo users an earlier version of this script created
  // with the admin as their creator.
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  const userId = existing?.id ?? createId();
  return prisma.user.upsert({
    where: { email },
    update: { name, roles: { connect: { id: roleId } }, creator_id: userId, updater_id: actorId },
    create: {
      id: userId,
      email,
      name,
      password,
      creator_id: userId,
      updater_id: actorId,
      roles: { connect: { id: roleId } },
    },
  });
}

// ── Parts (requirements §5) ──────────────────────────────────────────────────

async function seedParts(actorId: string): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const part of DEMO_PARTS) {
    const data = {
      name: part.name,
      role_text: part.roleText,
      behavior_kind: part.behaviorKind,
      behavior_params: JSON.stringify(part.params),
      monthly_cost: part.monthlyCost,
      max_outgoing: part.maxOutgoing,
      updater_id: actorId,
    };
    // part_type.code is not unique in the DB (see prisma/schema.prisma), so find-then-write.
    const existing = await prisma.part_type.findFirst({ where: { code: part.code }, orderBy: { created_at: 'asc' } });
    const row = existing
      ? await prisma.part_type.update({ where: { id: existing.id }, data })
      : await prisma.part_type.create({ data: { ...data, code: part.code, creator_id: actorId } });
    ids.set(part.code, row.id);

    await prisma.part_type_real_example.deleteMany({ where: { part_type_id: row.id } });
    if (part.examples.length) {
      await prisma.part_type_real_example.createMany({
        data: part.examples.map((label, i) => ({ part_type_id: row.id, label, sort_order: i + 1 })),
      });
    }
  }
  // Connection rules need every part to exist first.
  for (const part of DEMO_PARTS) {
    await prisma.part_type.update({
      where: { id: ids.get(part.code)! },
      data: { connectable_to: { set: part.connectsTo.map((code) => ({ id: ids.get(code)! })) } },
    });
  }
  return ids;
}

/** Remove parts an earlier demo seeded, once no board, stage or rule refers to them. */
async function removeObsoleteParts() {
  for (const code of OBSOLETE_PART_CODES) {
    const rows = await prisma.part_type.findMany({
      where: {
        code,
        unlocked_stages: { none: {} },
        stage_available_parts: { none: {} },
        stage_events: { none: {} },
        stage_goals: { none: {} },
      },
      select: { id: true },
    });
    for (const { id } of rows) {
      // Boards are JSON text: a part on any of them keeps its type (as part_type's delete check does).
      const needle = `"partTypeId":${JSON.stringify(id)}`;
      const [onBoards, onDrills, onClears] = await Promise.all([
        prisma.board.count({ where: { layout: { contains: needle } } }),
        prisma.drill.count({ where: { layout: { contains: needle } } }),
        prisma.user_stage_progress.count({ where: { cleared_layout: { contains: needle } } }),
      ]);
      if (onBoards + onDrills + onClears > 0) continue;
      await prisma.part_type.update({ where: { id }, data: { connectable_to: { set: [] }, connectable_from: { set: [] } } });
      await prisma.part_type.delete({ where: { id } });
    }
  }
}

// ── Boards ───────────────────────────────────────────────────────────────────

/** Find (by name + owner) or create a pre-placed board, and give it `layout`. */
async function writeBoard(name: string, layout: Layout, actorId: string) {
  const text = serializeLayout(layout);
  const existing = await prisma.board.findFirst({ where: { name, creator_id: actorId } });
  return existing
    ? prisma.board.update({ where: { id: existing.id }, data: { layout: text, updater_id: actorId } })
    : prisma.board.create({ data: { name, layout: text, creator_id: actorId, updater_id: actorId } });
}

// ── Chapters and stages (requirements §3, §9) ────────────────────────────────

async function seedStage(s: DemoStage, chapterId: string, parts: Map<string, string>, actorId: string) {
  const partId = (code: string) => {
    const id = parts.get(code);
    if (!id) throw new Error(`seed-demo: stage ${s.code} refers to unknown part ${code}`);
    return id;
  };
  const preplaced = await writeBoard(`${s.code} 初期配置`, toLayout(s.preplaced, null, partId), actorId);

  const data = {
    chapter_id: chapterId,
    sort_order: s.sortOrder,
    title: s.title,
    story: s.story,
    grid_cols: GRID_COLS,
    grid_rows: GRID_ROWS,
    ticks: TICKS,
    traffic_pattern: s.traffic.pattern,
    traffic_params: JSON.stringify(s.traffic.params),
    unlock_part_type_id: s.unlock ? partId(s.unlock) : null,
    preplaced_board_id: preplaced.id,
    status: 'published' as const,
    updater_id: actorId,
  };
  const stage = await prisma.stage.upsert({
    where: { code: s.code },
    update: data,
    create: { ...data, code: s.code, revision: 1, creator_id: actorId },
  });

  await prisma.stage_available_part.deleteMany({ where: { stage_id: stage.id } });
  await prisma.stage_available_part.createMany({
    data: Object.entries(s.available).map(([code, max_count]) => ({ stage_id: stage.id, part_type_id: partId(code), max_count })),
  });

  await prisma.stage_event.deleteMany({ where: { stage_id: stage.id } });
  for (const e of s.events) {
    await prisma.stage_event.create({
      data: {
        stage_id: stage.id,
        tick: e.tick,
        event_type: 'fail',
        // Either a named pre-placed node or a part type + count, never both.
        target_node_key: e.node ?? null,
        target_part_type_id: e.node ? null : partId(e.part!),
        target_count: e.node ? null : (e.count ?? 1),
        recover_at_tick: e.recoverAt ?? null,
      },
    });
  }

  await prisma.stage_goal.deleteMany({ where: { stage_id: stage.id } });
  await prisma.stage_goal.createMany({
    data: s.goals.map((g) => ({
      stage_id: stage.id,
      goal_kind: g.kind,
      numeric_value: g.part ? null : (g.value ?? null),
      target_part_type_id: g.part ? partId(g.part) : null,
    })),
  });

  // Unlock card: only for a stage that unlocks a part (requirements §3).
  if (s.card) {
    await prisma.explanation_card.upsert({
      where: { stage_id: stage.id },
      update: { ...s.card, updater_id: actorId },
      create: { ...s.card, stage_id: stage.id, creator_id: actorId, updater_id: actorId },
    });
  } else {
    await prisma.explanation_card.deleteMany({ where: { stage_id: stage.id } });
  }

  const quiz = await prisma.quiz.upsert({
    where: { stage_id: stage.id },
    update: { question: s.quiz.question, explanation: s.quiz.explanation, updater_id: actorId },
    create: { stage_id: stage.id, question: s.quiz.question, explanation: s.quiz.explanation, creator_id: actorId, updater_id: actorId },
  });
  await prisma.quiz_choice.deleteMany({ where: { quiz_id: quiz.id } });
  await prisma.quiz_choice.createMany({
    data: s.quiz.choices.map(([text, is_correct], i) => ({ quiz_id: quiz.id, sort_order: i + 1, text, is_correct })),
  });

  return stage.id;
}

async function seedStages(parts: Map<string, string>, actorId: string) {
  const chapterIds = new Map<number, string>();
  for (const c of DEMO_CHAPTERS) {
    const row = await prisma.chapter.upsert({
      where: { sort_order: c.sortOrder },
      update: { title: c.title, description: c.description, updater_id: actorId },
      create: { sort_order: c.sortOrder, title: c.title, description: c.description, creator_id: actorId, updater_id: actorId },
    });
    chapterIds.set(c.sortOrder, row.id);
  }

  const stageIds = new Map<string, string>();
  for (const s of DEMO_STAGES) {
    stageIds.set(s.code, await seedStage(s, chapterIds.get(s.chapter)!, parts, actorId));
  }
  return stageIds;
}

// ── Player records ───────────────────────────────────────────────────────────

async function seedPlayerRecords(playerId: string, parts: Map<string, string>, stages: Map<string, string>) {
  const now = new Date();
  const earlier = new Date(now.getTime() - 60 * 60 * 1000);
  const partId = (code: string) => parts.get(code)!;
  const stage11 = DEMO_STAGES.find((s) => s.code === '1-1')!;
  const stage12 = DEMO_STAGES.find((s) => s.code === '1-2')!;

  // 1-1: cleared with its "clear" check configuration.
  const solution = stage11.checks.find((c) => c.expected === 'clear')!;
  const stage11Id = stages.get('1-1')!;
  const progress = {
    card_seen_at: earlier,
    cleared_at: now,
    best_cost: DEMO_PARTS.find((p) => p.code === 'webserver')!.monthlyCost,
    cleared_stage_revision: 1,
    cleared_layout: serializeLayout(toLayout(solution.board, stage11Id, partId)),
    updater_id: playerId,
  };
  await prisma.user_stage_progress.upsert({
    where: { creator_id_stage_id: { creator_id: playerId, stage_id: stage11Id } },
    update: progress,
    create: { ...progress, stage_id: stage11Id, creator_id: playerId },
  });

  // 1-2: card seen, and a half-built drill (the web server is placed and connected, the
  // database is not there yet).
  const stage12Id = stages.get('1-2')!;
  await prisma.user_stage_progress.upsert({
    where: { creator_id_stage_id: { creator_id: playerId, stage_id: stage12Id } },
    update: { card_seen_at: now, updater_id: playerId },
    create: { stage_id: stage12Id, card_seen_at: now, creator_id: playerId, updater_id: playerId },
  });
  const draftLayout = toLayout(
    { nodes: [...stage12.preplaced.nodes, ['webserver-1', 'webserver', 1, 2]], edges: [['user-1', 'webserver-1']] },
    stage12Id,
    partId,
  );
  await prisma.drill.upsert({
    where: { creator_id_stage_id: { creator_id: playerId, stage_id: stage12Id } },
    update: { layout: serializeLayout(draftLayout), updater_id: playerId },
    create: { stage_id: stage12Id, layout: serializeLayout(draftLayout), creator_id: playerId, updater_id: playerId },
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

  await removeObsoleteParts();

  console.log(`Demo data ready: ${DEMO_PARTS.length} parts, ${DEMO_CHAPTERS.length} chapters, ${DEMO_STAGES.length} stages.`);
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
