import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Clear } from '@/lib/puzzle/clear_check';

const evaluateClear = vi.fn<(...args: unknown[]) => Promise<Clear | null>>();
vi.mock('@/lib/puzzle/clear_check', () => ({ evaluateClear: (...args: unknown[]) => evaluateClear(...args) }));

import { validateCustomRules } from './service_validation_custom';

const board = '{"stageId":"s1","nodes":[],"edges":[]}';
const genuine: Clear = { layoutText: board, cost: 40000, revision: 2 };
const first = new Date('2026-12-01T10:00:00Z');

type Row = Record<string, unknown>;
const noClear: Row = { stage_id: 's1', card_seen_at: null, cleared_at: null, best_cost: null, cleared_stage_revision: null, cleared_layout: null };
const recorded: Row = { stage_id: 's1', card_seen_at: null, cleared_at: first, best_cost: 40000, cleared_stage_revision: 2, cleared_layout: board };

const run = (data: Row, prev: Row | null = null) => validateCustomRules({}, data, prev ? 'p1' : null, prev, 'u1');
const key = async (p: Promise<void>) => p.then(() => 'ok', (e: { messageKey?: string }) => e.messageKey ?? String(e));

describe('user_stage_progress save check', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    evaluateClear.mockResolvedValue(genuine);
  });

  it('accepts a record without a clear, also as the form sends it (empty numbers as 0)', async () => {
    await expect(run(noClear)).resolves.toBeUndefined();
    await expect(run({ ...noClear, best_cost: 0, cleared_stage_revision: 0, cleared_layout: '' })).resolves.toBeUndefined();
    expect(evaluateClear).not.toHaveBeenCalled();
  });

  it('accepts a genuine new clear saved now', async () => {
    await expect(run({ ...recorded, cleared_at: new Date() })).resolves.toBeUndefined();
    expect(evaluateClear).toHaveBeenCalledWith({}, 's1', board);
  });

  it('refuses a clear given only in part', async () => {
    expect(await key(run({ ...noClear, cleared_at: new Date(), best_cost: 100 }))).toContain('progressClearIncomplete');
  });

  it('refuses a board that does not clear the stage', async () => {
    evaluateClear.mockResolvedValue(null);
    expect(await key(run({ ...recorded, cleared_at: new Date() }))).toContain('progressClearNotCleared');
  });

  it('refuses a cost or revision other than the board\'s', async () => {
    expect(await key(run({ ...recorded, cleared_at: new Date(), best_cost: 1 }))).toContain('progressClearMismatch');
    expect(await key(run({ ...recorded, cleared_at: new Date(), cleared_stage_revision: 1 }))).toContain('progressClearMismatch');
  });

  it('refuses a new clear dated other than now', async () => {
    expect(await key(run(recorded))).toContain('progressClearTime');
  });

  it('passes an unchanged clear without playing it again (saving the card seen)', async () => {
    await expect(run({ ...recorded, card_seen_at: new Date(), cleared_at: new Date(first.getTime() + 30_000) }, recorded)).resolves.toBeUndefined();
    expect(evaluateClear).not.toHaveBeenCalled();
  });

  it('on the same revision, takes only a cheaper clear that keeps the first clear time', async () => {
    const prev = { ...recorded, best_cost: 50000 };
    await expect(run(recorded, prev)).resolves.toBeUndefined();
    expect(await key(run({ ...recorded, cleared_at: new Date() }, prev))).toContain('progressClearTime');
    evaluateClear.mockResolvedValue({ ...genuine, cost: 60000 });
    expect(await key(run({ ...recorded, best_cost: 60000 }, prev))).toContain('progressClearNotImproved');
  });

  it('refuses taking a recorded clear away', async () => {
    expect(await key(run(noClear, recorded))).toContain('progressClearRemoved');
  });
});
