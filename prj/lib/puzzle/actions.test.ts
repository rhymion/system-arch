import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSessionUserIdOrThrow = vi.fn();
const getModelPermissions = vi.fn();
const loadStageConfig = vi.fn();

const findUnique = vi.fn();
const findFirst = vi.fn();
const checkedUpdateUserDraft = vi.fn();
const checkedAddUserDraft = vi.fn();
const enforceActionRateLimit = vi.fn();

vi.mock('@/lib/prisma', () => ({
  default: { user_draft: { findUnique: (a: unknown) => findUnique(a), findFirst: (a: unknown) => findFirst(a) } },
}));
vi.mock('@/lib/user_draft/checked', () => ({
  checkedUpdateUserDraft: (...a: unknown[]) => checkedUpdateUserDraft(...a),
  checkedAddUserDraft: (...a: unknown[]) => checkedAddUserDraft(...a),
}));
vi.mock('@/lib/rate-limit/action', () => ({ enforceActionRateLimit: (id: string) => enforceActionRateLimit(id) }));
vi.mock('@/lib/security-event', () => ({ logSecurityEventForError: vi.fn() }));
vi.mock('@/lib/authz', () => ({
  getSessionUserIdOrThrow: () => getSessionUserIdOrThrow(),
  getModelPermissions: (model: string, userId: string) => getModelPermissions(model, userId),
}));
vi.mock('./stage_config', () => ({ loadStageConfig: (...args: unknown[]) => loadStageConfig(...args) }));

import { getStageConfig, saveDraftAndOpenStage } from './actions';
import { AppError } from '@/lib/_errors';

const allow = { permissions: { read: true } };
const deny = { permissions: { read: false } };

describe('getStageConfig (server action)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionUserIdOrThrow.mockResolvedValue('user-1');
    loadStageConfig.mockResolvedValue({ stageId: 'stage-1' });
  });

  it('returns the stage for a user who may read stages and parts', async () => {
    getModelPermissions.mockResolvedValue(allow);
    await expect(getStageConfig('stage-1')).resolves.toEqual({ stageId: 'stage-1' });
    expect(getModelPermissions).toHaveBeenCalledWith('stage', 'user-1');
    expect(getModelPermissions).toHaveBeenCalledWith('part_type', 'user-1');
  });

  it('rejects a caller who is not signed in, without reading anything', async () => {
    getSessionUserIdOrThrow.mockRejectedValue(new Error('SESSION_EXPIRED'));
    await expect(getStageConfig('stage-1')).rejects.toThrow();
    expect(loadStageConfig).not.toHaveBeenCalled();
  });

  it.each([
    ['stage', deny, allow],
    ['part_type', allow, deny],
  ])('rejects a user who may not read %s', async (_name, stagePerm, partPerm) => {
    getModelPermissions.mockImplementation(async (model: string) => (model === 'stage' ? stagePerm : partPerm));
    await expect(getStageConfig('stage-1')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(loadStageConfig).not.toHaveBeenCalled();
  });

  it('returns null for an empty stage id', async () => {
    getModelPermissions.mockResolvedValue(allow);
    await expect(getStageConfig('')).resolves.toBeNull();
    expect(loadStageConfig).not.toHaveBeenCalled();
  });
});

describe('saveDraftAndOpenStage (server action)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionUserIdOrThrow.mockResolvedValue('user-1');
    getModelPermissions.mockResolvedValue(allow);
    findUnique.mockResolvedValue({ id: 'draft-1', stage_id: 'stage-1', board_id: 'board-1' });
    findFirst.mockResolvedValue({ id: 'draft-9' });
    checkedUpdateUserDraft.mockResolvedValue(undefined);
  });

  it('saves the layout through the checked update, with the opened layout as the snapshot, then opens the next stage', async () => {
    await expect(saveDraftAndOpenStage('draft-1', 'BASE', 'NOW', 'stage-2')).resolves.toEqual({ ok: true, draftId: 'draft-9' });
    expect(enforceActionRateLimit).toHaveBeenCalledWith('user-1');
    expect(checkedUpdateUserDraft).toHaveBeenCalledWith(
      'user-1', 'draft-1', 'stage-1', 'NOW',
      JSON.stringify({ id: 'draft-1', stage_id: 'stage-1', layout: 'BASE', board_id: 'board-1' }),
    );
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { creator_id: 'user-1', stage_id: 'stage-2' } }));
  });

  it('creates the next stage draft when the player has none yet', async () => {
    findFirst.mockResolvedValue(null);
    checkedAddUserDraft.mockResolvedValue({ id: 'draft-new' });
    await expect(saveDraftAndOpenStage('draft-1', 'BASE', 'NOW', 'stage-2')).resolves.toEqual({ ok: true, draftId: 'draft-new' });
    expect(checkedAddUserDraft).toHaveBeenCalledWith('user-1', 'stage-2', '');
  });

  it('rejects a caller who is not signed in, without saving anything', async () => {
    getSessionUserIdOrThrow.mockRejectedValue(new AppError('SESSION_EXPIRED', 'User not authenticated'));
    await expect(saveDraftAndOpenStage('draft-1', 'BASE', 'NOW', 'stage-2')).resolves.toMatchObject({ ok: false, errorCode: 'SESSION_EXPIRED' });
    expect(checkedUpdateUserDraft).not.toHaveBeenCalled();
  });

  // Security case (hand-written Server Action, not a generated matrix row): permission_denied
  it('returns PERMISSION_DENIED when the caller may not update the draft, and opens nothing', async () => {
    checkedUpdateUserDraft.mockRejectedValue(new AppError('PERMISSION_DENIED', 'denied'));
    await expect(saveDraftAndOpenStage('draft-1', 'BASE', 'NOW', 'stage-2')).resolves.toMatchObject({ ok: false, errorCode: 'PERMISSION_DENIED' });
    expect(findFirst).not.toHaveBeenCalled();
    expect(checkedAddUserDraft).not.toHaveBeenCalled();
  });

  it('returns NOT_FOUND for a draft that does not exist, without saving', async () => {
    findUnique.mockResolvedValue(null);
    await expect(saveDraftAndOpenStage('nope', 'BASE', 'NOW', 'stage-2')).resolves.toMatchObject({ ok: false, errorCode: 'NOT_FOUND' });
    expect(checkedUpdateUserDraft).not.toHaveBeenCalled();
  });

  it('passes a stale-layout CONFLICT and a rule violation back as failures', async () => {
    checkedUpdateUserDraft.mockRejectedValueOnce(new AppError('CONFLICT', 'stale'));
    await expect(saveDraftAndOpenStage('draft-1', 'BASE', 'NOW', 'stage-2')).resolves.toMatchObject({ ok: false, errorCode: 'CONFLICT' });
    checkedUpdateUserDraft.mockRejectedValueOnce(new AppError('VALIDATION', 'rule', 'layout', undefined, 'ValidationMessages.x', { n: 1 }));
    await expect(saveDraftAndOpenStage('draft-1', 'BASE', 'NOW', 'stage-2')).resolves.toMatchObject({
      ok: false, errorCode: 'VALIDATION', field: 'layout', messageKey: 'ValidationMessages.x', messageArgs: { n: 1 },
    });
    expect(findFirst).not.toHaveBeenCalled();
  });

  // Security case (hand-written Server Action, not a generated matrix row): invalid_input
  it.each([
    ['', 'BASE', 'NOW', 'stage-2'],
    ['draft-1', 'BASE', 'NOW', ''],
    ['draft-1', null, 'NOW', 'stage-2'],
    ['draft-1', 'BASE', 42, 'stage-2'],
  ])('rejects invalid input %#, without saving', async (draftId, base, now, next) => {
    await expect(saveDraftAndOpenStage(draftId as string, base as string, now as string, next as string))
      .resolves.toMatchObject({ ok: false, errorCode: 'VALIDATION' });
    expect(findUnique).not.toHaveBeenCalled();
    expect(checkedUpdateUserDraft).not.toHaveBeenCalled();
  });
});
