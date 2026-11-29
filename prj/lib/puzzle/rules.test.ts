import { describe, expect, it } from 'vitest';
import { edgeProblem, remainingByPart, validateLayout } from './rules';
import { parseLayout, removeNode, serializeLayout } from './layout';
import type { Layout, PartInfo, StageConfig } from './types';

const part = (id: string, connectableTo: string[], maxOutgoing: number | null): PartInfo => ({
  id, code: id, name: id, roleText: '', behaviorKind: 'processor', params: {}, monthlyCost: 0, maxOutgoing, connectableTo, iconUrl: null,
});

const ctx: Pick<StageConfig, 'gridCols' | 'gridRows' | 'parts' | 'available' | 'preplaced'> = {
  gridCols: 4,
  gridRows: 6,
  parts: [part('user', ['web'], 1), part('web', ['db'], 1), part('db', [], 0)],
  available: [{ partTypeId: 'web', maxCount: 2 }, { partTypeId: 'db', maxCount: 1 }],
  preplaced: { stageId: 's', nodes: [{ key: 'user-1', partTypeId: 'user', col: 1, row: 0, locked: true }], edges: [] },
};

const base: Layout = {
  stageId: 's',
  nodes: [
    { key: 'user-1', partTypeId: 'user', col: 1, row: 0, locked: true },
    { key: 'web-1', partTypeId: 'web', col: 1, row: 2 },
    { key: 'db-1', partTypeId: 'db', col: 1, row: 4 },
  ],
  edges: [{ from: 'user-1', to: 'web-1' }, { from: 'web-1', to: 'db-1' }],
};

const codes = (l: Layout) => validateLayout(l, ctx).map((i) => i.code);

describe('validateLayout', () => {
  it('accepts a board that follows every rule', () => {
    expect(validateLayout(base, ctx)).toEqual([]);
  });

  it('rejects a part the stage does not offer', () => {
    expect(codes({ ...base, nodes: [...base.nodes, { key: 'x', partTypeId: 'cache', col: 0, row: 5 }] })).toContain('unknownPart');
  });

  it('rejects a part outside the grid or on an occupied cell', () => {
    expect(codes({ ...base, nodes: [...base.nodes, { key: 'web-2', partTypeId: 'web', col: 4, row: 0 }] })).toContain('outOfGrid');
    expect(codes({ ...base, nodes: [...base.nodes, { key: 'web-2', partTypeId: 'web', col: 1, row: 2 }] })).toContain('cellOccupied');
  });

  it('rejects more parts than the stage allows', () => {
    const l = { ...base, nodes: [...base.nodes, { key: 'web-2', partTypeId: 'web', col: 0, row: 2 }, { key: 'web-3', partTypeId: 'web', col: 2, row: 2 }] };
    expect(codes(l)).toContain('overLimit');
  });

  it('rejects a moved or removed locked part', () => {
    expect(codes({ ...base, nodes: base.nodes.map((n) => (n.key === 'user-1' ? { ...n, col: 0 } : n)) })).toContain('lockedChanged');
    expect(codes(removeNode(base, 'user-1'))).toContain('lockedChanged');
  });

  it('rejects a connection the parts do not allow', () => {
    expect(codes({ ...base, edges: [...base.edges, { from: 'user-1', to: 'db-1' }] })).toContain('edgeNotAllowed');
  });

  it('rejects more outgoing lines than the part allows', () => {
    const l: Layout = {
      ...base,
      nodes: [...base.nodes, { key: 'web-2', partTypeId: 'web', col: 0, row: 2 }],
      edges: [...base.edges, { from: 'user-1', to: 'web-2' }],
    };
    expect(codes(l)).toContain('tooManyOutgoing');
  });

  it('rejects a line to itself, a duplicate line and a line to a missing part', () => {
    expect(codes({ ...base, edges: [...base.edges, { from: 'web-1', to: 'web-1' }] })).toContain('edgeSelf');
    expect(codes({ ...base, edges: [...base.edges, { from: 'web-1', to: 'db-1' }] })).toContain('edgeDuplicate');
    expect(codes({ ...base, edges: [...base.edges, { from: 'web-1', to: 'nope' }] })).toContain('edgeUnknownNode');
  });
});

describe('edgeProblem', () => {
  it('rejects a line that would close a loop', () => {
    const loopCtx = { ...ctx, parts: [part('user', ['web'], null), part('web', ['web'], null), part('db', [], 0)] };
    const l: Layout = {
      stageId: 's',
      nodes: [{ key: 'a', partTypeId: 'web', col: 0, row: 0 }, { key: 'b', partTypeId: 'web', col: 1, row: 0 }],
      edges: [{ from: 'a', to: 'b' }],
    };
    expect(edgeProblem(l, loopCtx, 'b', 'a')?.code).toBe('cycle');
  });
});

describe('remainingByPart', () => {
  it('counts the pre-placed parts against the limit', () => {
    expect(remainingByPart(base, ctx).get('web')).toBe(1);
    expect(remainingByPart(base, ctx).get('user')).toBe(0);
  });
});

describe('parseLayout', () => {
  it('round-trips a layout', () => {
    expect(parseLayout(serializeLayout(base))).toEqual(base);
  });
  it('reads empty text and {} as the empty layout', () => {
    expect(parseLayout('')).toEqual({ stageId: null, nodes: [], edges: [] });
    expect(parseLayout('{}')).toEqual({ stageId: null, nodes: [], edges: [] });
  });
  it('returns null for text that is not a layout', () => {
    expect(parseLayout('not json')).toBeNull();
    expect(parseLayout('{"nodes":[{"key":1}]}')).toBeNull();
  });
});
