import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_STAGES, toLayout, toStageConfig } from './demo_stages';
import { serializeLayout } from './layout';
import type { StageConfig } from './types';

const loadStageConfig = vi.fn<(...args: unknown[]) => Promise<StageConfig | null>>();
vi.mock('./stage_config', () => ({ loadStageConfig: (...args: unknown[]) => loadStageConfig(...args) }));
const checkedAdd = vi.fn();
const checkedUpdate = vi.fn();
vi.mock('@/lib/user_stage_progress/checked', () => ({
  checkedAddUserStageProgressInTx: (...args: unknown[]) => checkedAdd(...args),
  checkedUpdateUserStageProgressInTx: (...args: unknown[]) => checkedUpdate(...args),
}));

import { recordDraftClear } from './progress';

const stage = DEMO_STAGES.find((s) => s.code === '1-2')!;
const config = toStageConfig(stage);
const boardOf = (expected: 'clear' | 'fail') =>
  serializeLayout(toLayout(stage.checks.find((c) => c.expected === expected)!.board, config.stageId, (code) => code));
const clearing = boardOf('clear');
const clearingCost = 10000 + 30000; // web server + database

type Progress = { id: string; card_seen_at?: Date | null; cleared_at: Date | null; best_cost: number | null; cleared_stage_revision: number | null; cleared_layout: string | null };

function fakeTx(layout: string, existing: Progress | null, revision = 1) {
  return {
    drill: {
      findUnique: vi.fn().mockResolvedValue({ stage_id: config.stageId, layout, creator_id: 'u1' }),
    },
    stage: { findUnique: vi.fn().mockResolvedValue({ revision }) },
    user_stage_progress: { findUnique: vi.fn().mockResolvedValue(existing) },
  };
}

describe('recordDraftClear', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadStageConfig.mockResolvedValue(config);
  });

  it('records a first clear with its cost and its board', async () => {
    const tx = fakeTx(clearing, null);
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('recorded');
    // As the drill's owner, in the drill save's transaction: stage, card_seen_at, cleared_at, best_cost, revision, board.
    expect(checkedAdd).toHaveBeenCalledWith(tx, 'u1', config.stageId, null, expect.any(Date), clearingCost, 1, clearing);
  });

  it('records nothing for a board that does not clear, or that is not a layout', async () => {
    for (const layout of [boardOf('fail'), 'Test Layout', '']) {
      const tx = fakeTx(layout, null);
      await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('notCleared');
      expect(checkedAdd).not.toHaveBeenCalled();
    }
  });

  it('keeps the first clear time and replaces the board when the clear is cheaper', async () => {
    const first = new Date('2026-01-01T00:00:00Z');
    const seen = new Date('2025-12-31T00:00:00Z');
    const tx = fakeTx(clearing, { id: 'p1', card_seen_at: seen, cleared_at: first, best_cost: clearingCost + 5000, cleared_stage_revision: 1, cleared_layout: 'old' });
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('recorded');
    expect(checkedUpdate).toHaveBeenCalledWith(tx, 'u1', 'p1', config.stageId, seen, first, clearingCost, 1, clearing, null);
  });

  it('changes nothing for a clear that is not cheaper on the same revision', async () => {
    const tx = fakeTx(clearing, { id: 'p1', cleared_at: new Date(), best_cost: clearingCost, cleared_stage_revision: 1, cleared_layout: 'b' });
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('notImproved');
    expect(checkedUpdate).not.toHaveBeenCalled();
  });

  it('records a clear of a newer revision afresh, even at a higher cost', async () => {
    const tx = fakeTx(clearing, { id: 'p1', cleared_at: new Date('2026-01-01'), best_cost: 1, cleared_stage_revision: 1, cleared_layout: 'b' }, 2);
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('recorded');
    const [, , , , , clearedAt, bestCost, revision] = checkedUpdate.mock.calls[0] as [unknown, unknown, unknown, unknown, unknown, Date, number, number];
    expect(revision).toBe(2);
    expect(bestCost).toBe(clearingCost);
    expect(clearedAt.getTime()).toBeGreaterThan(new Date('2026-01-01').getTime());
  });

  it('records nothing for a progress row the player already has, when the stage has no goals', async () => {
    loadStageConfig.mockResolvedValue({ ...config, goals: [] });
    const tx = fakeTx(clearing, null);
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('notCleared');
  });
});
