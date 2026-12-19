// Custom save-time validation for user_stage_progress (write-once stub, kept in prj/).
//
// A clear record is written by the drill save (lib/puzzle/progress.ts), through the same checked
// entry points a player's own API call reaches. Players may create and update their own records
// (the card they have seen), so this check is what keeps a clear genuine, whichever path writes it:
//
// - The clear fields go together: cleared_at, best_cost, cleared_stage_revision and cleared_layout
//   are all set (a clear) or none is. The generated form sends an empty number as 0, so 0 counts
//   as unset for best_cost and cleared_stage_revision.
// - A clear that stays as it was passes (saving the card seen, for example). The form shows
//   cleared_at to the minute, so a minute's difference still counts as the same time.
// - A new or changed clear must be one the server can play through (lib/puzzle/clear_check.ts):
//   the board clears the stage on its current revision, and best_cost is its monthly cost.
// - On the same revision a changed clear must be cheaper than the recorded one and keep its
//   cleared_at; otherwise cleared_at is the time of the save.
// - A recorded clear cannot be taken away (delete the record instead).

import type { PrismaClient } from '@/app/generated/prisma/client';
import { AppError } from '@/lib/_errors';
import { evaluateClear } from '@/lib/puzzle/clear_check';

type Tx = Pick<PrismaClient, 'stage' | 'part_type'>;

/** How far cleared_at may be from the time of the save, or from the recorded time. */
const CLOCK_SLACK_MS = 60_000;

type ClearFields = { clearedAt: Date; bestCost: number; revision: number; layout: string };

function reject(key: string, field: string, message: string): never {
  throw new AppError('VALIDATION', message, field, undefined, `ValidationMessages.${key}`);
}

function setNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

/** The clear a payload or a stored row holds; null when it holds none; 'partial' when only some of it. */
function clearOf(row: Record<string, unknown>): ClearFields | null | 'partial' {
  const clearedAt = row.cleared_at ? new Date(row.cleared_at as string | Date) : null;
  const bestCost = setNumber(row.best_cost);
  const revision = setNumber(row.cleared_stage_revision);
  const layout = typeof row.cleared_layout === 'string' && row.cleared_layout !== '' ? row.cleared_layout : null;
  const set = [clearedAt, bestCost, revision, layout].filter((v) => v !== null).length;
  if (set === 0) return null;
  // best_cost 0 is unset (above), so a free board's clear has no cost to show: allow it.
  if (clearedAt && revision !== null && layout !== null) return { clearedAt, bestCost: bestCost ?? 0, revision, layout };
  return 'partial';
}

function near(a: Date, b: Date): boolean {
  return Math.abs(a.getTime() - b.getTime()) <= CLOCK_SLACK_MS;
}

export async function validateCustomRules(
  rawTx: unknown,
  data: Record<string, unknown>,
  _currentId: string | null,
  prevRow: Record<string, unknown> | null,
  _actorId: string,
): Promise<void> {
  const tx = rawTx as Tx;
  const next = clearOf(data);
  const prev = prevRow ? clearOf(prevRow) : null;
  const prevClear = prev && prev !== 'partial' ? prev : null;

  if (next === 'partial') {
    reject('progressClearIncomplete', 'cleared_at', 'clear fields are set only in part');
  }
  if (next === null) {
    if (prevClear) reject('progressClearRemoved', 'cleared_at', 'a recorded clear cannot be removed');
    return;
  }

  const sameStage = !prevRow || prevRow.stage_id === data.stage_id;
  if (
    prevClear && sameStage
    && prevClear.layout === next.layout && prevClear.bestCost === next.bestCost && prevClear.revision === next.revision
    && near(prevClear.clearedAt, next.clearedAt)
  ) {
    return;
  }

  const stageId = typeof data.stage_id === 'string' ? data.stage_id : '';
  const clear = await evaluateClear(tx, stageId, next.layout);
  if (!clear) reject('progressClearNotCleared', 'cleared_layout', 'the board does not clear the stage');
  if (clear.cost !== next.bestCost || clear.revision !== next.revision) {
    reject('progressClearMismatch', 'best_cost', 'best_cost or cleared_stage_revision is not the board\'s');
  }

  if (prevClear && sameStage && prevClear.revision === next.revision) {
    if (next.bestCost >= prevClear.bestCost) reject('progressClearNotImproved', 'best_cost', 'not cheaper than the recorded clear');
    if (!near(prevClear.clearedAt, next.clearedAt)) reject('progressClearTime', 'cleared_at', 'cleared_at must stay the first clear time');
    return;
  }
  if (!near(next.clearedAt, new Date())) reject('progressClearTime', 'cleared_at', 'cleared_at must be the time of the save');
}
