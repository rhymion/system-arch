// Simulation of a board (requirements §6). Pure and UI-free, so it runs in the browser
// for the "実行" button and in Vitest alike.
//
// Model, per tick (1 tick = 1 second):
//  - the stage's traffic (rps for this tick) leaves the source nodes, split evenly between
//    them, and flows along the edges in topological order;
//  - processor (Webサーバー, データベース): handles up to `capacity`, the rest fails. A
//    processor with outgoing edges passes what it handled on (split evenly); one without
//    outgoing edges is where the request ends — handled there = success;
//  - balancer: up to `capacity`, split evenly between the outgoing nodes that are up (it skips
//    failed ones); with none up, everything fails;
//  - cache: up to `capacity`; `hitRate` of it is answered here (success) and counts as having
//    reached every node behind it; the rest goes on;
//  - queue: adds what arrives to its buffer (up to `bufferSize`, the rest fails), then lets out
//    as much as the nodes behind it can take this tick;
//  - a failed node (stage event) fails everything sent to it;
//  - a request that arrives at a node that cannot finish it (a source, balancer or cache with
//    nowhere to go) fails. What is still queued when the stage ends counts as failed.

import type { GoalKindCode, Layout, LayoutNode, PartInfo, StageConfig } from './types';
import { monthlyCost } from './layout';

export type NodeLoad = 'ok' | 'busy' | 'over' | 'down';

export type NodeTick = {
  inflow: number;
  handled: number;
  dropped: number;
  /** inflow / capacity (0 when the node has no capacity) */
  load: number;
  status: NodeLoad;
  /** queue only: requests waiting after this tick */
  buffered?: number;
};

export type TickResult = {
  tick: number;
  sent: number;
  succeeded: number;
  failed: number;
  /** requests moved along each edge this tick, keyed "from>to" */
  edgeFlow: Record<string, number>;
  nodes: Record<string, NodeTick>;
};

export type NodeSummary = {
  peakLoad: number;
  dropped: number;
  /** the worst status seen during the run */
  status: NodeLoad;
};

export type GoalResult = {
  kind: GoalKindCode;
  ok: boolean;
  /** the measured value: success ratio, yen, or 1/0 for require_reach */
  actual: number;
  /** the target: ratio, yen, or the part name for require_reach */
  target: number | string | null;
};

export type SimulationResult = {
  ticks: TickResult[];
  sent: number;
  succeeded: number;
  failed: number;
  successRate: number;
  /** success rate from the first event tick on (null when the stage has no event) */
  successRateAfterEvent: number | null;
  monthlyCost: number;
  /** part type ids requests reached (were handled by, or answered for by a cache in front) */
  reachedPartTypes: string[];
  nodes: Record<string, NodeSummary>;
  goals: GoalResult[];
  cleared: boolean;
};

const BUSY_LOAD = 0.8;

/** Requests the stage sends in `tick` (0-based). */
export function trafficAt(config: Pick<StageConfig, 'trafficPattern' | 'trafficParams'>, tick: number): number {
  const p = config.trafficParams;
  if (config.trafficPattern === 'spike') {
    const base = p.baseRps ?? p.rps ?? 0;
    const start = p.startTick ?? 0;
    const duration = p.durationTicks ?? 1;
    return tick >= start && tick < start + duration ? (p.peakRps ?? base) : base;
  }
  return p.rps ?? 0;
}

/** success_rate goals may be written as a ratio (0.95) or a percentage (95). */
export function asRatio(v: number): number {
  return v > 1 ? v / 100 : v;
}

function worse(a: NodeLoad, b: NodeLoad): NodeLoad {
  const order: NodeLoad[] = ['ok', 'busy', 'over', 'down'];
  return order.indexOf(a) >= order.indexOf(b) ? a : b;
}

function topoOrder(layout: Layout): LayoutNode[] {
  const indeg = new Map(layout.nodes.map((n) => [n.key, 0]));
  for (const e of layout.edges) indeg.set(e.to, (indeg.get(e.to) ?? 0) + 1);
  const byKey = new Map(layout.nodes.map((n) => [n.key, n]));
  const queue = layout.nodes.filter((n) => indeg.get(n.key) === 0).map((n) => n.key);
  const order: LayoutNode[] = [];
  while (queue.length) {
    const k = queue.shift()!;
    order.push(byKey.get(k)!);
    for (const e of layout.edges.filter((x) => x.from === k)) {
      indeg.set(e.to, indeg.get(e.to)! - 1);
      if (indeg.get(e.to) === 0) queue.push(e.to);
    }
  }
  // A cycle (rejected by the rules anyway) leaves nodes out: they simply get no traffic.
  return order;
}

/** Which nodes are down at `tick`, by layout key. */
function downNodes(layout: Layout, config: StageConfig, tick: number): Set<string> {
  const down = new Set<string>();
  for (const ev of config.events) {
    if (tick < ev.tick || (ev.recoverAtTick !== null && tick >= ev.recoverAtTick)) continue;
    if (ev.nodeKey) {
      if (layout.nodes.some((n) => n.key === ev.nodeKey)) down.add(ev.nodeKey);
    } else if (ev.partTypeId) {
      // "N of this part stop": the first N on the board, in layout order.
      layout.nodes
        .filter((n) => n.partTypeId === ev.partTypeId && !down.has(n.key))
        .slice(0, ev.count ?? 1)
        .forEach((n) => down.add(n.key));
    }
  }
  return down;
}

export function simulate(layout: Layout, config: StageConfig): SimulationResult {
  const parts = new Map<string, PartInfo>(config.parts.map((p) => [p.id, p]));
  const order = topoOrder(layout);
  const outgoing = new Map<string, string[]>(layout.nodes.map((n) => [n.key, []]));
  for (const e of layout.edges) outgoing.get(e.from)?.push(e.to);
  const byKey = new Map(layout.nodes.map((n) => [n.key, n]));
  const behavior = (n: LayoutNode) => parts.get(n.partTypeId)?.behaviorKind ?? 'processor';
  const param = (n: LayoutNode, name: string, fallback: number) => parts.get(n.partTypeId)?.params[name] ?? fallback;
  const sources = layout.nodes.filter((n) => behavior(n) === 'source');

  const buffers = new Map<string, number>();
  const reached = new Set<string>();
  const summaries: Record<string, NodeSummary> = Object.fromEntries(
    layout.nodes.map((n) => [n.key, { peakLoad: 0, dropped: 0, status: 'ok' as NodeLoad }]),
  );
  const firstEvent = config.events.length ? Math.min(...config.events.map((e) => e.tick)) : null;

  const ticks: TickResult[] = [];
  for (let t = 0; t < config.ticks; t++) {
    const down = downNodes(layout, config, t);
    const inflow = new Map<string, number>(layout.nodes.map((n) => [n.key, 0]));
    const edgeFlow: Record<string, number> = {};
    const nodes: Record<string, NodeTick> = {};
    const sent = trafficAt(config, t);
    let succeeded = 0;
    let failed = 0;

    // How much `key` can still take in this tick: used by a queue to pace its output.
    const room = (key: string, seen = new Set<string>()): number => {
      const n = byKey.get(key);
      if (!n || down.has(key) || seen.has(key)) return 0;
      seen.add(key);
      const free = Math.max(0, param(n, 'capacity', Infinity) - inflow.get(key)!);
      const outs = outgoing.get(key)!.filter((k) => !down.has(k));
      switch (behavior(n)) {
        case 'balancer':
          return Math.min(free, outs.reduce((s, k) => s + room(k, new Set(seen)), 0));
        case 'queue':
          return Math.max(0, param(n, 'bufferSize', 0) - (buffers.get(key) ?? 0) - inflow.get(key)!);
        default:
          return free;
      }
    };

    const send = (from: string, to: string, amount: number) => {
      if (amount <= 0) return;
      inflow.set(to, inflow.get(to)! + amount);
      edgeFlow[`${from}>${to}`] = (edgeFlow[`${from}>${to}`] ?? 0) + amount;
    };
    const splitEvenly = (from: string, targets: string[], amount: number) => {
      targets.forEach((k) => send(from, k, amount / targets.length));
    };
    /** Everything reachable from `key` counts as reached (cache hits answer for it). */
    const markReachedBehind = (key: string, seen = new Set<string>()) => {
      for (const k of outgoing.get(key) ?? []) {
        if (seen.has(k)) continue;
        seen.add(k);
        reached.add(byKey.get(k)!.partTypeId);
        markReachedBehind(k, seen);
      }
    };

    if (sources.length) sources.forEach((s) => inflow.set(s.key, inflow.get(s.key)! + sent / sources.length));
    else failed += sent;

    for (const n of order) {
      const key = n.key;
      const arrived = inflow.get(key)!;
      const outs = outgoing.get(key)!;
      const kind = behavior(n);
      const capacity = param(n, 'capacity', Infinity);
      const tick: NodeTick = { inflow: arrived, handled: 0, dropped: 0, load: 0, status: 'ok' };

      if (down.has(key)) {
        tick.dropped = arrived;
        tick.status = 'down';
        failed += arrived;
      } else if (kind === 'source') {
        tick.handled = arrived;
        if (outs.length) splitEvenly(key, outs, arrived);
        else {
          tick.dropped = arrived;
          failed += arrived;
        }
      } else if (kind === 'queue') {
        const before = buffers.get(key) ?? 0;
        const space = Math.max(0, param(n, 'bufferSize', 0) - before);
        const accepted = Math.min(arrived, space);
        tick.dropped = arrived - accepted;
        failed += tick.dropped;
        let buffered = before + accepted;
        const alive = outs.filter((k) => !down.has(k));
        const release = Math.min(buffered, capacity, alive.reduce((s, k) => s + room(k), 0));
        if (release > 0) splitEvenly(key, alive, release);
        buffered -= release;
        buffers.set(key, buffered);
        tick.handled = release;
        tick.buffered = buffered;
        tick.load = param(n, 'bufferSize', 0) > 0 ? buffered / param(n, 'bufferSize', 0) : 0;
        if (tick.dropped > 0) tick.status = 'over';
        else if (tick.load >= BUSY_LOAD) tick.status = 'busy';
        if (release > 0) reached.add(n.partTypeId);
      } else {
        const handled = Math.min(arrived, capacity);
        tick.handled = handled;
        tick.dropped = arrived - handled;
        failed += tick.dropped;
        tick.load = Number.isFinite(capacity) && capacity > 0 ? arrived / capacity : 0;
        if (tick.dropped > 0) tick.status = 'over';
        else if (tick.load >= BUSY_LOAD) tick.status = 'busy';
        if (handled > 0) reached.add(n.partTypeId);

        if (kind === 'cache') {
          const hits = handled * param(n, 'hitRate', 0);
          succeeded += hits;
          if (hits > 0) markReachedBehind(key);
          const misses = handled - hits;
          if (outs.length) splitEvenly(key, outs, misses);
          else failed += misses;
        } else if (kind === 'balancer') {
          const alive = outs.filter((k) => !down.has(k));
          if (alive.length) splitEvenly(key, alive, handled);
          else failed += handled;
        } else if (outs.length) {
          splitEvenly(key, outs, handled);
        } else {
          succeeded += handled;
        }
      }

      nodes[key] = tick;
      const s = summaries[key];
      s.peakLoad = Math.max(s.peakLoad, tick.load);
      s.dropped += tick.dropped;
      s.status = worse(s.status, tick.status);
    }

    ticks.push({ tick: t, sent, succeeded, failed, edgeFlow, nodes });
  }

  // Whatever is still queued when the stage ends never got an answer.
  let leftover = 0;
  for (const v of buffers.values()) leftover += v;
  if (ticks.length && leftover > 0) ticks[ticks.length - 1].failed += leftover;

  const totals = (from: number) => ticks.filter((x) => x.tick >= from).reduce(
    (acc, x) => ({ sent: acc.sent + x.sent, succeeded: acc.succeeded + x.succeeded }),
    { sent: 0, succeeded: 0 },
  );
  const all = totals(0);
  const sent = all.sent;
  const succeeded = Math.min(all.succeeded, sent);
  const failedTotal = sent - succeeded;
  const successRate = sent > 0 ? succeeded / sent : 1;
  const afterEvent = firstEvent === null ? null : totals(firstEvent);
  const successRateAfterEvent = afterEvent === null ? null
    : afterEvent.sent > 0 ? Math.min(afterEvent.succeeded, afterEvent.sent) / afterEvent.sent : 1;
  const cost = monthlyCost(layout, config.parts);

  const goals: GoalResult[] = config.goals.map((g) => {
    switch (g.kind) {
      case 'success_rate': {
        const target = asRatio(g.value ?? 1);
        return { kind: g.kind, ok: successRate >= target - 1e-9, actual: successRate, target };
      }
      case 'success_rate_after_event': {
        const target = asRatio(g.value ?? 1);
        const actual = successRateAfterEvent ?? successRate;
        return { kind: g.kind, ok: actual >= target - 1e-9, actual, target };
      }
      case 'max_monthly_cost':
        return { kind: g.kind, ok: cost <= (g.value ?? Infinity), actual: cost, target: g.value };
      case 'require_reach': {
        const ok = g.partTypeId !== null && reached.has(g.partTypeId);
        return { kind: g.kind, ok, actual: ok ? 1 : 0, target: g.partTypeId ? (parts.get(g.partTypeId)?.name ?? g.partTypeId) : null };
      }
    }
  });

  return {
    ticks,
    sent,
    succeeded,
    failed: failedTotal,
    successRate,
    successRateAfterEvent,
    monthlyCost: cost,
    reachedPartTypes: [...reached],
    nodes: summaries,
    goals,
    cleared: goals.every((g) => g.ok),
  };
}
