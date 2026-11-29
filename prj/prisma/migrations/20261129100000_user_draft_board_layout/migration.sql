-- user_draft gets the board editor's layout (JSON text, lib/puzzle/types.ts Layout). Saving a
-- draft rewrites its board from the layout, and creates the board when there is none yet, so
-- board_id becomes nullable (SET NULL when the board is removed).

-- DropForeignKey
ALTER TABLE "user_draft" DROP CONSTRAINT "user_draft_board_id_fkey";

-- AlterTable
ALTER TABLE "user_draft" ADD COLUMN     "layout" TEXT NOT NULL DEFAULT '{}',
ALTER COLUMN "board_id" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "user_draft" ADD CONSTRAINT "user_draft_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "board"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill: build the layout of every existing draft from its current board, so the next save
-- keeps the parts and lines the player already placed instead of starting over from the
-- stage's pre-placed board.
UPDATE "user_draft" d
SET "layout" = json_build_object(
  'stageId', d."stage_id",
  'nodes', COALESCE((
    SELECT json_agg(
      json_build_object('key', n."name", 'partTypeId', n."part_type_id", 'col', n."col", 'row', n."row", 'locked', n."locked")
      ORDER BY n."created_at"
    )
    FROM "board_node" n WHERE n."board_id" = d."board_id"
  ), '[]'::json),
  'edges', COALESCE((
    SELECT json_agg(json_build_object('from', f."name", 'to', t."name"))
    FROM "board_edge" e
    JOIN "board_node" f ON f."id" = e."from_node_id"
    JOIN "board_node" t ON t."id" = e."to_node_id"
    WHERE e."board_id" = d."board_id"
  ), '[]'::json)
)::text
WHERE d."board_id" IS NOT NULL;
