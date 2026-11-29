// Placement rules of the board (requirements §6 "部品の制限", §8). Pure: the board editor
// uses them to grey out what cannot be done, and the save path (user_draft
// service_validation_custom.ts) runs validateLayout() again so the API cannot skip them.

import type { Layout, LayoutNode, PartInfo, StageConfig } from './types';

export type RuleIssueCode =
  | 'unknownPart'
  | 'outOfGrid'
  | 'cellOccupied'
  | 'duplicateKey'
  | 'overLimit'
  | 'lockedChanged'
  | 'edgeUnknownNode'
  | 'edgeSelf'
  | 'edgeDuplicate'
  | 'edgeNotAllowed'
  | 'tooManyOutgoing'
  | 'cycle';

export type RuleIssue = {
  code: RuleIssueCode;
  /** ICU arguments for the message (part / node names, limits). */
  args: Record<string, string | number>;
};

type Ctx = Pick<StageConfig, 'gridCols' | 'gridRows' | 'parts' | 'available' | 'preplaced'>;

function partMap(ctx: Ctx): Map<string, PartInfo> {
  return new Map(ctx.parts.map((p) => [p.id, p]));
}

/**
 * How many of each part may be on the board. Parts listed in `available` use its max_count
 * (which already counts the pre-placed ones). A part that is only pre-placed (e.g. the user,
 * which the stage gives you) may appear as many times as it is pre-placed, and no more.
 */
export function placementLimits(ctx: Ctx): Map<string, number> {
  const limits = new Map<string, number>();
  for (const n of ctx.preplaced.nodes) limits.set(n.partTypeId, (limits.get(n.partTypeId) ?? 0) + 1);
  for (const a of ctx.available) limits.set(a.partTypeId, Math.max(a.maxCount, limits.get(a.partTypeId) ?? 0));
  return limits;
}

export function countByPart(layout: Layout): Map<string, number> {
  const counts = new Map<string, number>();
  for (const n of layout.nodes) counts.set(n.partTypeId, (counts.get(n.partTypeId) ?? 0) + 1);
  return counts;
}

/** Parts left to place, by part type id (limit minus what is on the board). */
export function remainingByPart(layout: Layout, ctx: Ctx): Map<string, number> {
  const counts = countByPart(layout);
  const remaining = new Map<string, number>();
  for (const [id, limit] of placementLimits(ctx)) remaining.set(id, limit - (counts.get(id) ?? 0));
  return remaining;
}

function nodeName(n: LayoutNode, parts: Map<string, PartInfo>): string {
  return `${parts.get(n.partTypeId)?.name ?? '?'} (${n.key})`;
}

/** Why `from → to` cannot be added right now, or null when it can. */
export function edgeProblem(layout: Layout, ctx: Ctx, fromKey: string, toKey: string): RuleIssue | null {
  const parts = partMap(ctx);
  const from = layout.nodes.find((n) => n.key === fromKey);
  const to = layout.nodes.find((n) => n.key === toKey);
  if (!from || !to) return { code: 'edgeUnknownNode', args: { from: fromKey, to: toKey } };
  if (from.key === to.key) return { code: 'edgeSelf', args: { node: nodeName(from, parts) } };
  if (layout.edges.some((e) => e.from === fromKey && e.to === toKey)) {
    return { code: 'edgeDuplicate', args: { from: nodeName(from, parts), to: nodeName(to, parts) } };
  }
  const fromPart = parts.get(from.partTypeId);
  const toPart = parts.get(to.partTypeId);
  if (!fromPart || !toPart || !fromPart.connectableTo.includes(toPart.id)) {
    return { code: 'edgeNotAllowed', args: { from: fromPart?.name ?? '?', to: toPart?.name ?? '?' } };
  }
  const outgoing = layout.edges.filter((e) => e.from === fromKey).length;
  if (fromPart.maxOutgoing !== null && outgoing >= fromPart.maxOutgoing) {
    return { code: 'tooManyOutgoing', args: { node: nodeName(from, parts), max: fromPart.maxOutgoing } };
  }
  if (reaches(layout, toKey, fromKey)) {
    return { code: 'cycle', args: { from: nodeName(from, parts), to: nodeName(to, parts) } };
  }
  return null;
}

/** Is there a path start → … → goal along the layout's edges? */
function reaches(layout: Layout, start: string, goal: string): boolean {
  const next = new Map<string, string[]>();
  for (const e of layout.edges) next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  const seen = new Set<string>();
  const stack = [start];
  while (stack.length) {
    const k = stack.pop()!;
    if (k === goal) return true;
    if (seen.has(k)) continue;
    seen.add(k);
    stack.push(...(next.get(k) ?? []));
  }
  return false;
}

function hasCycle(layout: Layout): boolean {
  const next = new Map<string, string[]>();
  for (const e of layout.edges) next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  const state = new Map<string, 1 | 2>(); // 1 = on the stack, 2 = done
  const visit = (k: string): boolean => {
    if (state.get(k) === 1) return true;
    if (state.get(k) === 2) return false;
    state.set(k, 1);
    for (const t of next.get(k) ?? []) if (visit(t)) return true;
    state.set(k, 2);
    return false;
  };
  return layout.nodes.some((n) => visit(n.key));
}

/** Every rule the layout breaks. Empty = the board may be saved. */
export function validateLayout(layout: Layout, ctx: Ctx): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const parts = partMap(ctx);
  const limits = placementLimits(ctx);

  const keys = new Set<string>();
  const cells = new Set<string>();
  for (const n of layout.nodes) {
    if (keys.has(n.key)) issues.push({ code: 'duplicateKey', args: { node: n.key } });
    keys.add(n.key);
    if (!parts.has(n.partTypeId) || !limits.has(n.partTypeId)) {
      issues.push({ code: 'unknownPart', args: { node: n.key } });
      continue;
    }
    if (n.col < 0 || n.row < 0 || n.col >= ctx.gridCols || n.row >= ctx.gridRows) {
      issues.push({ code: 'outOfGrid', args: { node: nodeName(n, parts), cols: ctx.gridCols, rows: ctx.gridRows } });
    }
    const cell = `${n.col},${n.row}`;
    if (cells.has(cell)) issues.push({ code: 'cellOccupied', args: { node: nodeName(n, parts), col: n.col + 1, row: n.row + 1 } });
    cells.add(cell);
  }

  for (const [id, count] of countByPart(layout)) {
    const limit = limits.get(id);
    if (limit !== undefined && count > limit) {
      issues.push({ code: 'overLimit', args: { part: parts.get(id)?.name ?? '?', max: limit } });
    }
  }

  // A locked pre-placed node must stay where the stage put it, as the same part.
  for (const p of ctx.preplaced.nodes.filter((n) => n.locked)) {
    const n = layout.nodes.find((x) => x.key === p.key);
    if (!n || n.partTypeId !== p.partTypeId || n.col !== p.col || n.row !== p.row || !n.locked) {
      issues.push({ code: 'lockedChanged', args: { node: nodeName(p, parts) } });
    }
  }

  // Edges: check each one against the edges before it, so a duplicate or an extra
  // outgoing edge is reported once, on the edge that goes over.
  let built: Layout = { ...layout, edges: [] };
  for (const e of layout.edges) {
    const problem = edgeProblem(built, ctx, e.from, e.to);
    if (problem && problem.code !== 'cycle') issues.push(problem);
    built = { ...built, edges: [...built.edges, e] };
  }
  if (hasCycle(layout)) issues.push({ code: 'cycle', args: { from: '', to: '' } });

  return issues;
}

/** messages/*.json key (ValidationMessages namespace) of a rule issue. */
export function ruleMessageKey(code: RuleIssueCode): string {
  return `boardRule${code.charAt(0).toUpperCase()}${code.slice(1)}`;
}

/** Can one more of this part be placed? */
export function canPlacePart(layout: Layout, ctx: Ctx, partTypeId: string): boolean {
  return (remainingByPart(layout, ctx).get(partTypeId) ?? 0) > 0;
}
