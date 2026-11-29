'use client';

// Draws a board as SVG: the grid, the parts and the lines between them, plus — while a
// simulation is played back — each part's load colour (requirements §7: normal / yellow /
// red), the requests spilled at a part, and dots flowing along the lines (at most MAX_DOTS on
// screen; the rest are thinned out).

import type { KeyboardEvent } from 'react';
import type { Layout, LayoutEdge, PartInfo } from '@/lib/puzzle/types';
import type { NodeLoad, TickResult } from '@/lib/puzzle/simulate';

const CELL = 72;
const PAD = 6;
const MAX_DOTS = 50;

const STATUS_STYLE: Record<NodeLoad | 'idle', { fill: string; stroke: string }> = {
  idle: { fill: 'rgba(25, 118, 210, 0.10)', stroke: '#1976d2' },
  ok: { fill: 'rgba(46, 125, 50, 0.16)', stroke: '#2e7d32' },
  busy: { fill: 'rgba(237, 108, 2, 0.22)', stroke: '#ed6c02' },
  over: { fill: 'rgba(211, 47, 47, 0.22)', stroke: '#d32f2f' },
  down: { fill: 'rgba(120, 120, 120, 0.25)', stroke: '#757575' },
};

export type BoardSvgProps = {
  layout: Layout;
  parts: PartInfo[];
  cols: number;
  rows: number;
  selectedNode?: string | null;
  selectedEdge?: LayoutEdge | null;
  /** The cells a picked part may go to are highlighted. */
  placing?: boolean;
  /** Current tick of a simulation playback, if one is shown. */
  tick?: TickResult | null;
  /** Bumped on every tick so the dot animation restarts. */
  tickKey?: number;
  tickMs?: number;
  onCellClick?: (col: number, row: number) => void;
  onNodeClick?: (key: string) => void;
  onEdgeClick?: (edge: LayoutEdge) => void;
  ariaLabel: string;
};

function center(col: number, row: number) {
  return { x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 };
}

/** Shorten a line so it starts and ends at the edge of the part boxes, not their centers. */
function trim(a: { x: number; y: number }, b: { x: number; y: number }, by: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  return { x1: a.x + ux * by, y1: a.y + uy * by, x2: b.x - ux * by, y2: b.y - uy * by };
}

function onActivate(handler: (() => void) | undefined) {
  return (e: KeyboardEvent) => {
    if (handler && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      handler();
    }
  };
}

export default function BoardSvg({
  layout, parts, cols, rows, selectedNode, selectedEdge, placing, tick, tickKey = 0, tickMs = 400,
  onCellClick, onNodeClick, onEdgeClick, ariaLabel,
}: BoardSvgProps) {
  const partById = new Map(parts.map((p) => [p.id, p]));
  const nodeByKey = new Map(layout.nodes.map((n) => [n.key, n]));
  const occupied = new Set(layout.nodes.map((n) => `${n.col},${n.row}`));
  const width = cols * CELL;
  const height = rows * CELL;
  const half = CELL / 2 - PAD;

  // Dots: share MAX_DOTS between the lines in proportion to what flows on them.
  const flows = tick ? Object.entries(tick.edgeFlow).filter(([, v]) => v > 0) : [];
  const totalFlow = flows.reduce((s, [, v]) => s + v, 0);
  const dotsPerEdge = new Map(flows.map(([k, v]) => [k, Math.max(1, Math.round((v / totalFlow) * MAX_DOTS))]));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      style={{ maxWidth: width, display: 'block', touchAction: 'manipulation', color: 'inherit' }}
      role="group"
      aria-label={ariaLabel}
    >
      <defs>
        <marker id="puzzle-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
        </marker>
      </defs>

      {/* Grid cells */}
      {Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => {
        const free = !occupied.has(`${col},${row}`);
        return (
          <rect
            key={`c${col},${row}`}
            x={col * CELL + 2}
            y={row * CELL + 2}
            width={CELL - 4}
            height={CELL - 4}
            rx={8}
            fill={placing && free ? 'rgba(25, 118, 210, 0.12)' : 'rgba(127, 127, 127, 0.07)'}
            stroke={placing && free ? '#1976d2' : 'rgba(127, 127, 127, 0.25)'}
            strokeDasharray={placing && free ? '4 3' : undefined}
            onClick={onCellClick && free ? () => onCellClick(col, row) : undefined}
            style={{ cursor: onCellClick && free ? 'pointer' : 'default' }}
            role={onCellClick && free ? 'button' : undefined}
            tabIndex={onCellClick && free && placing ? 0 : undefined}
            aria-label={onCellClick && free ? `${col + 1}-${row + 1}` : undefined}
            onKeyDown={onCellClick && free ? onActivate(() => onCellClick(col, row)) : undefined}
          />
        );
      }))}

      {/* Lines */}
      {layout.edges.map((e) => {
        const from = nodeByKey.get(e.from);
        const to = nodeByKey.get(e.to);
        if (!from || !to) return null;
        const line = trim(center(from.col, from.row), center(to.col, to.row), half);
        const selected = selectedEdge?.from === e.from && selectedEdge?.to === e.to;
        const key = `${e.from}>${e.to}`;
        const dots = dotsPerEdge.get(key) ?? 0;
        return (
          <g key={key}>
            {/* wide transparent hit area so a line is easy to tap */}
            <line
              {...line}
              stroke="transparent"
              strokeWidth={16}
              onClick={onEdgeClick ? () => onEdgeClick(e) : undefined}
              style={{ cursor: onEdgeClick ? 'pointer' : 'default' }}
              role={onEdgeClick ? 'button' : undefined}
              tabIndex={onEdgeClick ? 0 : undefined}
              aria-label={onEdgeClick ? `${e.from} → ${e.to}` : undefined}
              onKeyDown={onEdgeClick ? onActivate(() => onEdgeClick(e)) : undefined}
            />
            <line
              {...line}
              stroke={selected ? '#1976d2' : 'currentColor'}
              strokeOpacity={selected ? 1 : 0.6}
              strokeWidth={selected ? 3.5 : 2}
              markerEnd="url(#puzzle-arrow)"
              pointerEvents="none"
            />
            {Array.from({ length: dots }, (_, i) => (
              <circle key={`${tickKey}-${i}`} r={3.5} fill="#1976d2" pointerEvents="none" cx={line.x1} cy={line.y1}>
                <animate attributeName="cx" from={line.x1} to={line.x2} dur={`${tickMs}ms`} begin={`${(i / dots) * tickMs}ms`} repeatCount="indefinite" />
                <animate attributeName="cy" from={line.y1} to={line.y2} dur={`${tickMs}ms`} begin={`${(i / dots) * tickMs}ms`} repeatCount="indefinite" />
              </circle>
            ))}
          </g>
        );
      })}

      {/* Parts */}
      {layout.nodes.map((n) => {
        const part = partById.get(n.partTypeId);
        const { x, y } = center(n.col, n.row);
        const state = tick?.nodes[n.key];
        const style = STATUS_STYLE[state?.status ?? 'idle'];
        const selected = selectedNode === n.key;
        return (
          <g
            key={n.key}
            onClick={onNodeClick ? () => onNodeClick(n.key) : undefined}
            style={{ cursor: onNodeClick ? 'pointer' : 'default' }}
            role={onNodeClick ? 'button' : undefined}
            tabIndex={onNodeClick ? 0 : undefined}
            aria-label={`${part?.name ?? '?'} ${n.key}`}
            aria-pressed={onNodeClick ? selected : undefined}
            onKeyDown={onNodeClick ? onActivate(() => onNodeClick(n.key)) : undefined}
          >
            <rect
              x={x - half}
              y={y - half}
              width={half * 2}
              height={half * 2}
              rx={10}
              fill={style.fill}
              stroke={selected ? '#1976d2' : style.stroke}
              strokeWidth={selected ? 4 : 2}
            />
            {part?.iconUrl ? (
              <image href={part.iconUrl} x={x - 14} y={y - half + 6} width={28} height={28} pointerEvents="none" />
            ) : null}
            <text
              x={x}
              y={part?.iconUrl ? y + 18 : y + 4}
              textAnchor="middle"
              fontSize={part && part.name.length > 6 ? 9 : 11}
              fill="currentColor"
              pointerEvents="none"
            >
              {part?.name ?? '?'}
            </text>
            <text x={x} y={y + half - 5} textAnchor="middle" fontSize={8} fill="currentColor" opacity={0.6} pointerEvents="none">
              {n.locked ? `🔒 ${n.key}` : n.key}
            </text>
            {state && state.dropped > 0 ? (
              // spilled requests fall off the side of the part
              <text x={x + half - 2} y={y - half + 10} textAnchor="end" fontSize={10} fontWeight="bold" fill="#d32f2f" pointerEvents="none">
                −{Math.round(state.dropped)}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}
