import { beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeLayout } from './layout';
import type { StageConfig } from './types';

const loadStageConfig = vi.fn<(...args: unknown[]) => Promise<Partial<StageConfig> | null>>();
vi.mock('./stage_config', () => ({ loadStageConfig: (...args: unknown[]) => loadStageConfig(...args) }));
const checkedUpdateDrill = vi.fn();
vi.mock('@/lib/drill/checked', () => ({ checkedUpdateDrillInTx: (...args: unknown[]) => checkedUpdateDrill(...args) }));

import { syncDraftLayout } from './drill_sync';

const preplaced = { stageId: 's1', nodes: [{ key: 'src', partTypeId: 'p1', col: 0, row: 0, locked: true }], edges: [] };
const stageBoard = serializeLayout(preplaced);
const fakeTx = (layout: string) => ({
  drill: { findUnique: vi.fn().mockResolvedValue({ stage_id: 's1', layout, updater_id: 'u2' }) },
});

describe('syncDraftLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadStageConfig.mockResolvedValue({ preplaced: { ...preplaced, stageId: 's1' } });
  });

  it('saves a drill without a board for its stage again, with the stage\'s board, as the user who saved it', async () => {
    for (const layout of ['{}', 'not a layout', serializeLayout({ ...preplaced, stageId: 'other' })]) {
      checkedUpdateDrill.mockClear();
      const tx = fakeTx(layout);
      await expect(syncDraftLayout(tx as never, 'd1')).resolves.toBe(true);
      expect(checkedUpdateDrill).toHaveBeenCalledWith(tx, 'u2', 'd1', 's1', stageBoard, null);
    }
  });

  it('leaves a board for the drill\'s stage as it is', async () => {
    const tx = fakeTx(serializeLayout({ stageId: 's1', nodes: [], edges: [] }));
    await expect(syncDraftLayout(tx as never, 'd1')).resolves.toBe(false);
    expect(checkedUpdateDrill).not.toHaveBeenCalled();
  });
});
