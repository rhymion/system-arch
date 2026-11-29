import type { Layout, LayoutEdge, LayoutNode, PartInfo } from './types';

export const EMPTY_LAYOUT: Layout = { stageId: null, nodes: [], edges: [] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/**
 * Parse user_draft.layout. Returns null when the text is not a layout at all (bad JSON,
 * wrong shape); `{}` and the empty string are the empty layout.
 */
export function parseLayout(text: string | null | undefined): Layout | null {
  if (text == null || text.trim() === '') return { ...EMPTY_LAYOUT };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const stageId = raw.stageId == null ? null : raw.stageId;
  if (stageId !== null && typeof stageId !== 'string') return null;
  const rawNodes = raw.nodes ?? [];
  const rawEdges = raw.edges ?? [];
  if (!Array.isArray(rawNodes) || !Array.isArray(rawEdges)) return null;

  const nodes: LayoutNode[] = [];
  for (const n of rawNodes) {
    if (!isRecord(n)) return null;
    if (typeof n.key !== 'string' || typeof n.partTypeId !== 'string' || !isInt(n.col) || !isInt(n.row)) return null;
    if (n.locked !== undefined && typeof n.locked !== 'boolean') return null;
    nodes.push({ key: n.key, partTypeId: n.partTypeId, col: n.col, row: n.row, ...(n.locked ? { locked: true } : {}) });
  }
  const edges: LayoutEdge[] = [];
  for (const e of rawEdges) {
    if (!isRecord(e) || typeof e.from !== 'string' || typeof e.to !== 'string') return null;
    edges.push({ from: e.from, to: e.to });
  }
  return { stageId, nodes, edges };
}

export function serializeLayout(layout: Layout): string {
  return JSON.stringify({
    stageId: layout.stageId,
    nodes: layout.nodes.map((n) => ({ key: n.key, partTypeId: n.partTypeId, col: n.col, row: n.row, ...(n.locked ? { locked: true } : {}) })),
    edges: layout.edges.map((e) => ({ from: e.from, to: e.to })),
  });
}

/** A fresh, unused node key for a part: `<code>-<n>` (web-1, web-2 ...). */
export function nextNodeKey(layout: Layout, part: Pick<PartInfo, 'code'>): string {
  const used = new Set(layout.nodes.map((n) => n.key));
  for (let i = 1; ; i++) {
    const key = `${part.code}-${i}`;
    if (!used.has(key)) return key;
  }
}

export function nodeAt(layout: Layout, col: number, row: number): LayoutNode | undefined {
  return layout.nodes.find((n) => n.col === col && n.row === row);
}

export function addNode(layout: Layout, node: LayoutNode): Layout {
  return { ...layout, nodes: [...layout.nodes, node] };
}

/** Remove a node and every edge touching it. */
export function removeNode(layout: Layout, key: string): Layout {
  return {
    ...layout,
    nodes: layout.nodes.filter((n) => n.key !== key),
    edges: layout.edges.filter((e) => e.from !== key && e.to !== key),
  };
}

export function addEdge(layout: Layout, edge: LayoutEdge): Layout {
  return { ...layout, edges: [...layout.edges, edge] };
}

export function removeEdge(layout: Layout, edge: LayoutEdge): Layout {
  return { ...layout, edges: layout.edges.filter((e) => !(e.from === edge.from && e.to === edge.to)) };
}

/** Total monthly cost of the parts on the board. */
export function monthlyCost(layout: Layout, parts: PartInfo[]): number {
  const cost = new Map(parts.map((p) => [p.id, p.monthlyCost]));
  return layout.nodes.reduce((sum, n) => sum + (cost.get(n.partTypeId) ?? 0), 0);
}
