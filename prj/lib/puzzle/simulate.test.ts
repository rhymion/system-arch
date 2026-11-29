import { describe, expect, it } from 'vitest';
import { simulate, trafficAt } from './simulate';
import type { Layout, PartInfo, StageConfig } from './types';

const part = (id: string, behaviorKind: PartInfo['behaviorKind'], params: Record<string, number>, monthlyCost = 0): PartInfo => ({
  id, code: id, name: id, roleText: '', behaviorKind, params, monthlyCost, maxOutgoing: null, connectableTo: [], iconUrl: null,
});

const PARTS = [
  part('user', 'source', {}),
  part('web', 'processor', { capacity: 100 }, 10000),
  part('db', 'processor', { capacity: 150 }, 30000),
  part('lb', 'balancer', { capacity: 1000 }, 10000),
  part('cache', 'cache', { capacity: 1000, hitRate: 0.8 }, 10000),
  part('queue', 'queue', { bufferSize: 1000 }, 5000),
];

function config(over: Partial<StageConfig> = {}): StageConfig {
  return {
    stageId: 's', code: 's', title: '', story: null, gridCols: 4, gridRows: 6, ticks: 10,
    trafficPattern: 'constant', trafficParams: { rps: 100 }, parts: PARTS, available: [],
    preplaced: { stageId: 's', nodes: [], edges: [] }, events: [], goals: [], ...over,
  };
}

function layout(nodes: [string, string][], edges: [string, string][]): Layout {
  return {
    stageId: 's',
    nodes: nodes.map(([key, partTypeId], i) => ({ key, partTypeId, col: i % 4, row: Math.floor(i / 4) })),
    edges: edges.map(([from, to]) => ({ from, to })),
  };
}

describe('trafficAt', () => {
  it('is flat for constant traffic', () => {
    expect(trafficAt({ trafficPattern: 'constant', trafficParams: { rps: 70 } }, 5)).toBe(70);
  });
  it('rises to the peak only inside the spike window', () => {
    const c = { trafficPattern: 'spike' as const, trafficParams: { baseRps: 100, peakRps: 400, startTick: 3, durationTicks: 2 } };
    expect([2, 3, 4, 5].map((t) => trafficAt(c, t))).toEqual([100, 400, 400, 100]);
  });
});

describe('simulate', () => {
  it('fails what a processor cannot handle', () => {
    const r = simulate(layout([['u', 'user'], ['w', 'web']], [['u', 'w']]), config({ trafficParams: { rps: 150 } }));
    expect(r.successRate).toBeCloseTo(100 / 150);
    expect(r.nodes.w.status).toBe('over');
  });

  it('marks a node busy at 80% load and above', () => {
    const r = simulate(layout([['u', 'user'], ['w', 'web']], [['u', 'w']]), config({ trafficParams: { rps: 90 } }));
    expect(r.successRate).toBe(1);
    expect(r.nodes.w.status).toBe('busy');
  });

  it('fails everything when the user is connected to nothing', () => {
    const r = simulate(layout([['u', 'user'], ['w', 'web']], []), config());
    expect(r.successRate).toBe(0);
  });

  it('splits evenly behind a load balancer and skips a failed server', () => {
    const l = layout([['u', 'user'], ['lb', 'lb'], ['w1', 'web'], ['w2', 'web'], ['w3', 'web']],
      [['u', 'lb'], ['lb', 'w1'], ['lb', 'w2'], ['lb', 'w3']]);
    const c = config({
      trafficParams: { rps: 200 },
      events: [{ tick: 5, nodeKey: 'w1', partTypeId: null, count: null, recoverAtTick: null }],
      goals: [{ kind: 'success_rate_after_event', value: 0.95, partTypeId: null }],
    });
    const r = simulate(l, c);
    expect(r.ticks[0].edgeFlow['lb>w1']).toBeCloseTo(200 / 3);
    expect(r.ticks[5].nodes.w1.status).toBe('down');
    expect(r.ticks[5].edgeFlow['lb>w2']).toBe(100);
    expect(r.successRateAfterEvent).toBe(1);
    expect(r.cleared).toBe(true);
  });

  it('stops N servers of a part type for a type-wide event, and recovers them', () => {
    const l = layout([['u', 'user'], ['lb', 'lb'], ['w1', 'web'], ['w2', 'web']], [['u', 'lb'], ['lb', 'w1'], ['lb', 'w2']]);
    const r = simulate(l, config({
      trafficParams: { rps: 200 },
      events: [{ tick: 2, nodeKey: null, partTypeId: 'web', count: 1, recoverAtTick: 4 }],
    }));
    expect(r.ticks[2].nodes.w1.status).toBe('down');
    expect(r.ticks[3].succeeded).toBe(100);
    expect(r.ticks[4].succeeded).toBe(200);
  });

  it('answers hitRate at the cache and sends the rest on, counting the database as reached', () => {
    const l = layout([['u', 'user'], ['w', 'web'], ['c', 'cache'], ['d', 'db']], [['u', 'w'], ['w', 'c'], ['c', 'd']]);
    const r = simulate(l, config({ goals: [{ kind: 'require_reach', value: null, partTypeId: 'db' }] }));
    expect(r.ticks[0].edgeFlow['c>d']).toBeCloseTo(20);
    expect(r.successRate).toBeCloseTo(1);
    expect(r.cleared).toBe(true);
  });

  it('buffers a spike in a queue and releases it at the pace of the servers behind it', () => {
    const l = layout([['u', 'user'], ['q', 'queue'], ['w', 'web']], [['u', 'q'], ['q', 'w']]);
    const c = config({ ticks: 8, trafficPattern: 'spike', trafficParams: { baseRps: 50, peakRps: 250, startTick: 1, durationTicks: 1 } });
    const r = simulate(l, c);
    expect(r.ticks[1].nodes.q.buffered).toBe(150);
    expect(r.ticks[2].nodes.q.buffered).toBe(100);
    expect(r.successRate).toBe(1);
  });

  it('counts what is still queued at the end as failed', () => {
    const l = layout([['u', 'user'], ['q', 'queue'], ['w', 'web']], [['u', 'q'], ['q', 'w']]);
    const r = simulate(l, config({ ticks: 2, trafficParams: { rps: 150 } }));
    expect(r.succeeded).toBe(200);
    expect(r.failed).toBe(100);
  });

  it('checks the monthly cost goal', () => {
    const l = layout([['u', 'user'], ['w1', 'web'], ['d', 'db']], [['u', 'w1'], ['w1', 'd']]);
    const r = simulate(l, config({ goals: [{ kind: 'max_monthly_cost', value: 30000, partTypeId: null }] }));
    expect(r.monthlyCost).toBe(40000);
    expect(r.goals[0].ok).toBe(false);
  });

  it('reads a success goal above 1 as a percentage', () => {
    const r = simulate(layout([['u', 'user'], ['w', 'web']], [['u', 'w']]), config({
      trafficParams: { rps: 100 }, goals: [{ kind: 'success_rate', value: 95, partTypeId: null }],
    }));
    expect(r.goals[0].target).toBe(0.95);
    expect(r.cleared).toBe(true);
  });
});
