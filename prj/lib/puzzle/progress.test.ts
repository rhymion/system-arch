import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_STAGES, toLayout, toStageConfig } from './demo_stages';
import { serializeLayout } from './layout';
import type { StageConfig } from './types';

const loadStageConfig = vi.fn<(...args: unknown[]) => Promise<StageConfig | null>>();
const writeBoardContents = vi.fn();
vi.mock('./stage_config', () => ({ loadStageConfig: (...args: unknown[]) => loadStageConfig(...args) }));
vi.mock('./board_sync', () => ({ writeBoardContents: (...args: unknown[]) => writeBoardContents(...args) }));

import { recordDraftClear } from './progress';

const stage = DEMO_STAGES.find((s) => s.code === '1-2')!;
const config = toStageConfig(stage);
const boardOf = (expected: 'clear' | 'fail') =>
  serializeLayout(toLayout(stage.checks.find((c) => c.expected === expected)!.board, config.stageId, (code) => code));
const clearing = boardOf('clear');
const clearingCost = 10000 + 30000; // web server + database

type Progress = { id: string; cleared_at: Date | null; best_cost: number | null; cleared_stage_revision: number | null; cleared_board_id: string | null };

function fakeTx(layout: string, existing: Progress | null, revision = 1) {
  return {
    user_draft: {
      findUnique: vi.fn().mockResolvedValue({ stage_id: config.stageId, layout, creator_id: 'u1', updater_id: 'u1', creator: { name: 'Player' } }),
    },
    stage: { findUnique: vi.fn().mockResolvedValue({ revision }) },
    user_stage_progress: {
      findUnique: vi.fn().mockResolvedValue(existing),
      update: vi.fn(),
      create: vi.fn(),
    },
    board: { create: vi.fn().mockResolvedValue({ id: 'cleared-board' }), deleteMany: vi.fn() },
  };
}

describe('recordDraftClear', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadStageConfig.mockResolvedValue(config);
  });

  it('records a first clear with its cost and a copy of the board', async () => {
    const tx = fakeTx(clearing, null);
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('recorded');
    expect(tx.board.create).toHaveBeenCalledWith({ data: expect.objectContaining({ kind: 'cleared', creator_id: 'u1' }) });
    expect(writeBoardContents).toHaveBeenCalledWith(tx, 'cleared-board', expect.objectContaining({ stageId: config.stageId }), { creatorId: 'u1', updaterId: 'u1' });
    expect(tx.user_stage_progress.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ stage_id: config.stageId, creator_id: 'u1', best_cost: clearingCost, cleared_stage_revision: 1, cleared_board_id: 'cleared-board', cleared_at: expect.any(Date) }),
    });
  });

  it('records nothing for a board that does not clear, or that is not a layout', async () => {
    for (const layout of [boardOf('fail'), 'Test Layout', '']) {
      const tx = fakeTx(layout, null);
      await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('notCleared');
      expect(tx.user_stage_progress.create).not.toHaveBeenCalled();
      expect(tx.board.create).not.toHaveBeenCalled();
    }
  });

  it('keeps the first clear time and replaces the board when the clear is cheaper', async () => {
    const first = new Date('2026-01-01T00:00:00Z');
    const tx = fakeTx(clearing, { id: 'p1', cleared_at: first, best_cost: clearingCost + 5000, cleared_stage_revision: 1, cleared_board_id: 'old-board' });
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('recorded');
    expect(tx.user_stage_progress.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: expect.objectContaining({ cleared_at: first, best_cost: clearingCost, cleared_board_id: 'cleared-board' }),
    });
    expect(tx.board.deleteMany).toHaveBeenCalledWith({ where: expect.objectContaining({ id: 'old-board', kind: 'cleared' }) });
  });

  it('changes nothing for a clear that is not cheaper on the same revision', async () => {
    const tx = fakeTx(clearing, { id: 'p1', cleared_at: new Date(), best_cost: clearingCost, cleared_stage_revision: 1, cleared_board_id: 'b' });
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('notImproved');
    expect(tx.user_stage_progress.update).not.toHaveBeenCalled();
    expect(tx.board.create).not.toHaveBeenCalled();
  });

  it('records a clear of a newer revision afresh, even at a higher cost', async () => {
    const tx = fakeTx(clearing, { id: 'p1', cleared_at: new Date('2026-01-01'), best_cost: 1, cleared_stage_revision: 1, cleared_board_id: 'b' }, 2);
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('recorded');
    const data = tx.user_stage_progress.update.mock.calls[0][0].data;
    expect(data.cleared_stage_revision).toBe(2);
    expect(data.best_cost).toBe(clearingCost);
    expect(data.cleared_at.getTime()).toBeGreaterThan(new Date('2026-01-01').getTime());
  });

  it('records nothing for a progress row the player already has, when the stage has no goals', async () => {
    loadStageConfig.mockResolvedValue({ ...config, goals: [] });
    const tx = fakeTx(clearing, null);
    await expect(recordDraftClear(tx as never, 'd1')).resolves.toBe('notCleared');
  });
});
