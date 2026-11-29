// Server side: read one stage from the database as a StageConfig. Used by the board editor's
// server action (lib/puzzle/actions.ts) and by the user_draft save hooks, which pass their
// transaction client so the read sees the same snapshot as the write.

import type { PrismaClient } from '@/app/generated/prisma/client';
import type { Layout, PartInfo, StageConfig } from './types';

type Db = Pick<PrismaClient, 'stage' | 'part_type'>;

function parseParams(text: string | null): Record<string, number> {
  if (!text) return {};
  try {
    const raw: unknown = JSON.parse(text);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number'),
    );
  } catch {
    return {};
  }
}

/** The parts with these ids (unknown ids are left out), oldest first. */
export async function loadParts(db: Pick<PrismaClient, 'part_type'>, ids: string[]): Promise<PartInfo[]> {
  const partRows = await db.part_type.findMany({
    where: { id: { in: [...new Set(ids)] } },
    include: { connectable_to: { select: { id: true } } },
    orderBy: { created_at: 'asc' },
  });
  return partRows.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    roleText: p.role_text,
    behaviorKind: p.behavior_kind,
    params: parseParams(p.behavior_params),
    monthlyCost: p.monthly_cost,
    maxOutgoing: p.max_outgoing,
    connectableTo: p.connectable_to.map((c) => c.id),
    iconUrl: p.icon_id ? `/api/attachments/${p.icon_id}` : null,
  }));
}

/**
 * The stage as a StageConfig, or null when there is no such stage. `extraPartIds`: further
 * parts to describe in `parts` (the parts of a board being checked against the stage).
 */
export async function loadStageConfig(db: Db, stageId: string, extraPartIds: string[] = []): Promise<StageConfig | null> {
  const stage = await db.stage.findUnique({
    where: { id: stageId },
    include: {
      available_parts: true,
      events: { orderBy: { tick: 'asc' } },
      goals: true,
      preplaced_board: { include: { nodes: { orderBy: { created_at: 'asc' } }, edges: true } },
    },
  });
  if (!stage) return null;

  const nodeKeyById = new Map((stage.preplaced_board?.nodes ?? []).map((n) => [n.id, n.name]));
  const preplaced: Layout = {
    stageId: stage.id,
    nodes: (stage.preplaced_board?.nodes ?? []).map((n) => ({
      key: n.name, partTypeId: n.part_type_id, col: n.col, row: n.row, ...(n.locked ? { locked: true } : {}),
    })),
    edges: (stage.preplaced_board?.edges ?? [])
      .filter((e) => nodeKeyById.has(e.from_node_id) && nodeKeyById.has(e.to_node_id))
      .map((e) => ({ from: nodeKeyById.get(e.from_node_id)!, to: nodeKeyById.get(e.to_node_id)! })),
  };

  const parts = await loadParts(db, [
    ...stage.available_parts.map((a) => a.part_type_id),
    ...preplaced.nodes.map((n) => n.partTypeId),
    ...extraPartIds,
  ]);

  return {
    stageId: stage.id,
    code: stage.code,
    title: stage.title,
    story: stage.story,
    gridCols: stage.grid_cols,
    gridRows: stage.grid_rows,
    ticks: stage.ticks,
    trafficPattern: stage.traffic_pattern,
    trafficParams: parseParams(stage.traffic_params),
    parts,
    available: stage.available_parts.map((a) => ({ partTypeId: a.part_type_id, maxCount: a.max_count })),
    preplaced,
    events: stage.events.map((e) => ({
      tick: e.tick,
      nodeKey: e.target_node_id ? (nodeKeyById.get(e.target_node_id) ?? null) : null,
      partTypeId: e.target_part_type_id,
      count: e.target_count,
      recoverAtTick: e.recover_at_tick,
    })),
    goals: stage.goals.map((g) => ({
      kind: g.goal_kind,
      value: g.numeric_value === null ? null : Number(g.numeric_value),
      partTypeId: g.target_part_type_id,
    })),
  };
}
