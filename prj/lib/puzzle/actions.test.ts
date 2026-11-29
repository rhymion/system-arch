import { beforeEach, describe, expect, it, vi } from 'vitest';

const getSessionUserIdOrThrow = vi.fn();
const getModelPermissions = vi.fn();
const loadStageConfig = vi.fn();

vi.mock('@/lib/prisma', () => ({ default: {} }));
vi.mock('@/lib/authz', () => ({
  getSessionUserIdOrThrow: () => getSessionUserIdOrThrow(),
  getModelPermissions: (model: string, userId: string) => getModelPermissions(model, userId),
}));
vi.mock('./stage_config', () => ({ loadStageConfig: (...args: unknown[]) => loadStageConfig(...args) }));

import { getStageConfig } from './actions';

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
