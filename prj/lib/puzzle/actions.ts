'use server';

// Server action of the board editor (components/user_draft/layout.tsx): the stage
// definition the editor draws and checks against. Read-only. The caller must be signed in and
// allowed to read stages and parts.

import prisma from '@/lib/prisma';
import { getModelPermissions, getSessionUserIdOrThrow } from '@/lib/authz';
import { AppError } from '@/lib/_errors';
import { loadStageConfig } from './stage_config';
import type { StageConfig } from './types';

export async function getStageConfig(stageId: string): Promise<StageConfig | null> {
  const userId = await getSessionUserIdOrThrow();
  if (typeof stageId !== 'string' || stageId === '') return null;
  const [{ permissions: stagePerms }, { permissions: partPerms }] = await Promise.all([
    getModelPermissions('stage', userId),
    getModelPermissions('part_type', userId),
  ]);
  if (!stagePerms.read || !partPerms.read) {
    throw new AppError('PERMISSION_DENIED', 'stage / part_type read permission required');
  }
  return loadStageConfig(prisma, stageId);
}
