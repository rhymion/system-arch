-- Boards become JSON text (lib/puzzle/types.ts Layout), written the way serializeLayout()
-- (lib/puzzle/layout.ts) writes them: no spaces, keys in this order, `locked` only when true.
-- part_type's delete check searches the text for `"partTypeId":"<id>"`, so the format matters.
--
-- 1. board.layout from each board's board_node / board_edge rows (stageId null).
-- 2. user_stage_progress.solution from its cleared board (stageId = the record's stage).
-- 3. drill.board_id and user_stage_progress.cleared_board_id go: a drill's board is its own
--    layout, and the board of a clear is solution.
-- 4. Only pre-placed boards stay rows of `board`: draft and cleared boards no stage uses are
--    deleted, and board.kind / BoardKind go.
-- 5. board_node and board_edge are dropped (their permission rows went in the previous migration).

-- ── 1. board.layout ──────────────────────────────────────────────────────────

ALTER TABLE "board" ADD COLUMN "layout" TEXT NOT NULL DEFAULT '{}';

UPDATE "board" b SET "layout" =
  '{"stageId":null,"nodes":[' ||
  COALESCE((
    SELECT string_agg(
      '{"key":' || to_json(n."name")::text ||
      ',"partTypeId":' || to_json(n."part_type_id")::text ||
      ',"col":' || n."col" || ',"row":' || n."row" ||
      CASE WHEN n."locked" THEN ',"locked":true' ELSE '' END || '}',
      ',' ORDER BY n."created_at", n."id")
    FROM "board_node" n WHERE n."board_id" = b."id"
  ), '') ||
  '],"edges":[' ||
  COALESCE((
    SELECT string_agg(
      '{"from":' || to_json(f."name")::text || ',"to":' || to_json(t."name")::text || '}',
      ',' ORDER BY e."created_at", e."id")
    FROM "board_edge" e
    JOIN "board_node" f ON f."id" = e."from_node_id"
    JOIN "board_node" t ON t."id" = e."to_node_id"
    WHERE e."board_id" = b."id"
  ), '') ||
  ']}';

-- ── 2. user_stage_progress.solution ────────────────────────────────────

ALTER TABLE "user_stage_progress" ADD COLUMN "solution" TEXT;

UPDATE "user_stage_progress" p SET "solution" =
  '{"stageId":' || to_json(p."stage_id")::text || substr(b."layout", length('{"stageId":null') + 1)
FROM "board" b WHERE b."id" = p."cleared_board_id";

-- ── 3. drill.board_id, user_stage_progress.cleared_board_id ─────────────────

ALTER TABLE "drill" DROP CONSTRAINT "drill_board_id_fkey";
DROP INDEX "drill_board_id_key";
ALTER TABLE "drill" DROP COLUMN "board_id";

ALTER TABLE "user_stage_progress" DROP CONSTRAINT "user_stage_progress_cleared_board_id_fkey";
DROP INDEX "user_stage_progress_cleared_board_id_idx";
ALTER TABLE "user_stage_progress" DROP COLUMN "cleared_board_id";

-- ── 4. Only pre-placed boards ────────────────────────────────────────────────

DELETE FROM "board" b
WHERE b."kind" <> 'preplaced'
  AND NOT EXISTS (SELECT 1 FROM "stage" s WHERE s."preplaced_board_id" = b."id");

ALTER TABLE "board" DROP COLUMN "kind";
DROP TYPE "BoardKind";

-- ── 5. board_node, board_edge ────────────────────────────────────────────────

DROP TABLE "board_edge";
DROP TABLE "board_node";
