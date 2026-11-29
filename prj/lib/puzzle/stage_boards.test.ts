import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_STAGES, toLayout, toStageConfig } from './demo_stages';
import type { StageConfig } from './types';

const loadStageConfig = vi.fn<(...args: unknown[]) => Promise<StageConfig | null>>();
vi.mock('./stage_config', () => ({ loadStageConfig: (...args: unknown[]) => loadStageConfig(...args) }));

import { issueAddedByBoardChange, nodeIssueField, stageBoardIssues } from './stage_boards';

const stage12 = DEMO_STAGES.find((s) => s.code === '1-2')!;
const config12 = toStageConfig(stage12);

describe('stageBoardIssues', () => {
  it('accepts every demo stage’s pre-placed board and check boards', () => {
    for (const s of DEMO_STAGES) {
      const config = toStageConfig(s);
      expect(stageBoardIssues(config.preplaced, config, 'preplaced'), s.code).toEqual([]);
      for (const c of s.checks) {
        expect(stageBoardIssues(toLayout(c.board, config.stageId, (code) => code), config, 'check'), `${s.code} ${c.expected}`).toEqual([]);
      }
    }
  });

  it('pre-placed: any part may be pre-placed, but it must fit on the grid', () => {
    const layout = { ...config12.preplaced, nodes: [...config12.preplaced.nodes, { key: 'q', partTypeId: 'queue', col: 9, row: 0 }] };
    const issues = stageBoardIssues(layout, { ...config12, parts: [...config12.parts, { ...config12.parts[0], id: 'queue', name: 'キュー' }] }, 'preplaced');
    expect(issues.map((i) => i.code)).toEqual(['outOfGrid']);
  });

  it('pre-placed: no more of an available part than its max_count', () => {
    const layout = {
      ...config12.preplaced,
      nodes: [...config12.preplaced.nodes, { key: 'w1', partTypeId: 'webserver', col: 0, row: 2 }, { key: 'w2', partTypeId: 'webserver', col: 1, row: 2 }],
    };
    expect(stageBoardIssues(layout, config12, 'preplaced').map((i) => i.code)).toEqual(['overLimit']);
  });

  it('check: the stage’s fixed parts must be there', () => {
    const layout = { ...config12.preplaced, nodes: [] };
    expect(stageBoardIssues(layout, config12, 'check').map((i) => i.code)).toContain('lockedChanged');
  });
});

describe('issueAddedByBoardChange', () => {
  const nodes = config12.preplaced.nodes.map((n, i) => ({
    id: `n${i}`, name: n.key, part_type_id: n.partTypeId, col: n.col, row: n.row, locked: Boolean(n.locked),
  }));
  function db(usedBy: { preplaced?: string[]; check?: string }) {
    return {
      board: {
        findUnique: vi.fn().mockResolvedValue({
          preplaced_stages: (usedBy.preplaced ?? []).map((id) => ({ id })),
          stage_check: usedBy.check ? { stage_id: usedBy.check } : null,
        }),
      },
      board_node: { findMany: vi.fn().mockResolvedValue(nodes) },
      board_edge: { findMany: vi.fn().mockResolvedValue([]) },
    } as never;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    loadStageConfig.mockResolvedValue(config12);
  });

  it('checks nothing on a board no stage uses', async () => {
    const issue = await issueAddedByBoardChange(db({}), 'b', (l) => ({ ...l, nodes: [...l.nodes, { key: 'x', partTypeId: 'webserver', col: 99, row: 99 }] }));
    expect(issue).toBeNull();
    expect(loadStageConfig).not.toHaveBeenCalled();
  });

  it('reports a part placed outside the grid of a check board', async () => {
    const issue = await issueAddedByBoardChange(db({ check: 'stage-1-2' }), 'b', (l) => ({ ...l, nodes: [...l.nodes, { key: 'w', partTypeId: 'webserver', col: 9, row: 0 }] }));
    expect(issue?.code).toBe('outOfGrid');
    expect(nodeIssueField(issue!)).toBe('col');
  });

  it('reports a connection the parts do not allow on a pre-placed board', async () => {
    const issue = await issueAddedByBoardChange(db({ preplaced: ['stage-1-2'] }), 'b', (l) => ({
      ...l,
      nodes: [...l.nodes, { key: 'db', partTypeId: 'database', col: 1, row: 3 }],
      edges: [{ from: l.nodes[0].key, to: 'db' }],
    }));
    expect(issue?.code).toBe('edgeNotAllowed');
  });

  it('only reports what the change adds', async () => {
    // the board already breaks a rule (a part off the grid): other parts can still be edited
    const broken = db({ check: 'stage-1-2' }) as unknown as { board_node: { findMany: ReturnType<typeof vi.fn> } };
    broken.board_node.findMany.mockResolvedValue([...nodes, { id: 'nx', name: 'off', part_type_id: 'webserver', col: 9, row: 9, locked: false }]);
    const unchanged = await issueAddedByBoardChange(broken as never, 'b', (l) => l);
    expect(unchanged).toBeNull();
    const addDb = await issueAddedByBoardChange(broken as never, 'b', (l) => ({ ...l, nodes: [...l.nodes, { key: 'db', partTypeId: 'database', col: 2, row: 4 }] }));
    expect(addDb).toBeNull();
    // ... but a second part off the grid is a new issue
    const second = await issueAddedByBoardChange(broken as never, 'b', (l) => ({ ...l, nodes: [...l.nodes, { key: 'db', partTypeId: 'database', col: 7, row: 0 }] }));
    expect(second?.code).toBe('outOfGrid');
  });
});
