// Server side: write a user_draft's layout to its board (board / board_node / board_edge), inside
// the transaction that saves the draft. Called from lib/user_draft/service_after_create.ts and
// service_after_update.ts, so the draft and its whole board are saved together or not at all.
//
// user_draft.layout is what the board editor edits; the board rows are the normalized copy the
// rest of the app (stage events, checks, clear records) works with. The board is rewritten from
// the layout on every save, so edit a draft's board through its draft, not through the
// board_node / board_edge pages.

import type { PrismaClient } from '@/app/generated/prisma/client';
import { EMPTY_LAYOUT, parseLayout, serializeLayout } from './layout';
import { loadStageConfig } from './stage_config';
import type { Layout } from './types';

export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'>;

/**
 * Make the draft's board match its layout.
 *
 * - A layout for another stage (or an empty one) is replaced by the stage's pre-placed board:
 *   that is how a new draft starts, and what happens when a draft is moved to another stage.
 * - Text that is not a layout is left in user_draft.layout as it is, and the board gets the
 *   stage's pre-placed parts.
 * - `createBoard`: a draft without a board gets a new `draft` board, owned by the draft's
 *   creator. Only on create — board_id is read-only, so an update never sets it; a draft whose
 *   board is gone (removed on the board pages) keeps only its layout.
 */
export async function syncDraftBoard(tx: Tx, draftId: string, { createBoard }: { createBoard: boolean }): Promise<void> {
  const draft = await tx.user_draft.findUnique({
    where: { id: draftId },
    include: { stage: { select: { code: true } }, creator: { select: { name: true } } },
  });
  if (!draft) return;
  const config = await loadStageConfig(tx, draft.stage_id);
  if (!config) return;

  // Text that is not a layout at all is kept as typed (the editor says it cannot be read, and
  // the player can clear it); the board meanwhile holds the stage's starting state.
  const parsed = parseLayout(draft.layout);
  let layout: Layout = parsed ?? { ...EMPTY_LAYOUT };
  if (layout.stageId !== draft.stage_id) layout = { ...config.preplaced, stageId: draft.stage_id };
  const layoutText = parsed === null ? draft.layout : serializeLayout(layout);

  let boardId = draft.board_id;
  const boardName = `${draft.stage.code} 下書き（${draft.creator.name}）`;
  if (boardId) {
    await tx.board.update({ where: { id: boardId }, data: { name: boardName, updater_id: draft.updater_id } });
  } else if (createBoard) {
    const board = await tx.board.create({
      data: { name: boardName, kind: 'draft', creator_id: draft.creator_id, updater_id: draft.updater_id },
    });
    boardId = board.id;
  }
  if (boardId !== draft.board_id || layoutText !== draft.layout) {
    await tx.user_draft.update({ where: { id: draftId }, data: { board_id: boardId, layout: layoutText } });
  }
  if (!boardId) return;

  await writeBoardContents(tx, boardId, layout, { creatorId: draft.creator_id, updaterId: draft.updater_id });
}

/** Replace a board's nodes and edges with the layout's. Edges go with their nodes (onDelete: Cascade). */
export async function writeBoardContents(
  tx: Tx,
  boardId: string,
  layout: Layout,
  { creatorId, updaterId }: { creatorId: string; updaterId: string },
): Promise<void> {
  await tx.board_node.deleteMany({ where: { board_id: boardId } });
  const nodeIds = new Map<string, string>();
  for (const n of layout.nodes) {
    const node = await tx.board_node.create({
      data: {
        board_id: boardId,
        part_type_id: n.partTypeId,
        name: n.key,
        col: n.col,
        row: n.row,
        locked: n.locked ?? false,
        creator_id: creatorId,
        updater_id: updaterId,
      },
    });
    nodeIds.set(n.key, node.id);
  }
  const edges = layout.edges.filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to));
  if (edges.length) {
    await tx.board_edge.createMany({
      data: edges.map((e) => ({
        board_id: boardId,
        from_node_id: nodeIds.get(e.from)!,
        to_node_id: nodeIds.get(e.to)!,
        creator_id: creatorId,
        updater_id: updaterId,
      })),
    });
  }
}

/** Remove draft boards nothing points at any more (left behind by a deleted user_draft). */
export async function deleteOrphanDraftBoards(tx: Tx): Promise<void> {
  await tx.board.deleteMany({
    where: {
      kind: 'draft',
      user_draft: null,
      stage_check: null,
      preplaced_stages: { none: {} },
      cleared_progresses: { none: {} },
    },
  });
}
