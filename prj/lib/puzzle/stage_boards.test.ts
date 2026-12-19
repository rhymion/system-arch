import { describe, expect, it } from 'vitest';
import { DEMO_STAGES, toStageConfig } from './demo_stages';
import { preplacedBoardIssues } from './stage_boards';

const stage12 = DEMO_STAGES.find((s) => s.code === '1-2')!;
const config12 = toStageConfig(stage12);

describe('preplacedBoardIssues', () => {
  it('accepts every demo stage’s pre-placed board', () => {
    for (const s of DEMO_STAGES) {
      const config = toStageConfig(s);
      expect(preplacedBoardIssues(config.preplaced, config), s.code).toEqual([]);
    }
  });

  it('any part may be pre-placed, but it must fit on the grid', () => {
    const layout = { ...config12.preplaced, nodes: [...config12.preplaced.nodes, { key: 'q', partTypeId: 'queue', col: 9, row: 0 }] };
    const issues = preplacedBoardIssues(layout, { ...config12, parts: [...config12.parts, { ...config12.parts[0], id: 'queue', name: 'キュー' }] });
    expect(issues.map((i) => i.code)).toEqual(['outOfGrid']);
  });

  it('no more of an available part than its max_count', () => {
    const layout = {
      ...config12.preplaced,
      nodes: [...config12.preplaced.nodes, { key: 'w1', partTypeId: 'webserver', col: 0, row: 2 }, { key: 'w2', partTypeId: 'webserver', col: 1, row: 2 }],
    };
    expect(preplacedBoardIssues(layout, config12).map((i) => i.code)).toEqual(['overLimit']);
  });

  it('connections the parts do not allow', () => {
    const layout = {
      ...config12.preplaced,
      nodes: [...config12.preplaced.nodes, { key: 'db', partTypeId: 'database', col: 1, row: 3 }],
      edges: [{ from: config12.preplaced.nodes[0].key, to: 'db' }],
    };
    expect(preplacedBoardIssues(layout, config12).map((i) => i.code)).toContain('edgeNotAllowed');
  });
});
