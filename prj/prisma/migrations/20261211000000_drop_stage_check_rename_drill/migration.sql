-- 1. stage_check is dropped. Whether a stage clears is decided by the stage's own definition
--    (goals, budget, events), so nothing ever read the check boards; the demo stages' clear /
--    fail configurations are kept as test data (lib/puzzle/demo_stages.ts, demo_stages.test.ts).
--    Its boards go with it, and the 'check' board kind is removed.
-- 2. user_draft is renamed to drill (the table, its indexes and constraints, and the entity name
--    stored in permissions and dashboard widgets).
-- 3. board_node / board_edge lose their screens and routes, so their permission rows go. A stage
--    event names its target part by name (stage_event.target_node_key, the board_node name on the
--    stage's pre-placed board) instead of through a FK to board_node. This step runs first, before
--    any board_node row is deleted.

-- ── 3a. stage_event.target_node_id -> target_node_key ────────────────────────

ALTER TABLE "stage_event" ADD COLUMN "target_node_key" TEXT;
UPDATE "stage_event" e SET "target_node_key" = n."name"
FROM "board_node" n WHERE n."id" = e."target_node_id";
ALTER TABLE "stage_event" DROP CONSTRAINT "stage_event_target_node_id_fkey";
DROP INDEX "stage_event_target_node_id_idx";
ALTER TABLE "stage_event" DROP COLUMN "target_node_id";

-- ── 1. stage_check ───────────────────────────────────────────────────────────

-- A check board is used by nothing else (stage_check.board_id was unique), but leave one alone if
-- something has come to point at it. The board FK goes first so the boards can be deleted while
-- stage_check still says which they are.
ALTER TABLE "stage_check" DROP CONSTRAINT "stage_check_board_id_fkey";
DELETE FROM "board" b
WHERE (b."id" IN (SELECT "board_id" FROM "stage_check") OR b."kind" = 'check')
  AND NOT EXISTS (SELECT 1 FROM "stage" s WHERE s."preplaced_board_id" = b."id")
  AND NOT EXISTS (SELECT 1 FROM "user_draft" d WHERE d."board_id" = b."id")
  AND NOT EXISTS (SELECT 1 FROM "user_stage_progress" p WHERE p."cleared_board_id" = b."id");

DROP TABLE "stage_check";
DROP TYPE "StageCheckExpected";

-- Any check board still in use becomes a pre-placed one (the kind a hand-made board would have).
UPDATE "board" SET "kind" = 'preplaced' WHERE "kind" = 'check';

ALTER TYPE "BoardKind" RENAME TO "BoardKind_old";
CREATE TYPE "BoardKind" AS ENUM ('preplaced', 'draft', 'cleared');
ALTER TABLE "board" ALTER COLUMN "kind" TYPE "BoardKind" USING ("kind"::text::"BoardKind");
DROP TYPE "BoardKind_old";

DELETE FROM "permission" WHERE "name" = 'stage_check';
DELETE FROM "dashboard_widget" WHERE "entity_name" = 'stage_check';

-- ── 2. user_draft -> drill ───────────────────────────────────────────────────

ALTER TABLE "user_draft" RENAME TO "drill";

ALTER TABLE "drill" RENAME CONSTRAINT "user_draft_pkey" TO "drill_pkey";
ALTER TABLE "drill" RENAME CONSTRAINT "user_draft_stage_id_fkey" TO "drill_stage_id_fkey";
ALTER TABLE "drill" RENAME CONSTRAINT "user_draft_board_id_fkey" TO "drill_board_id_fkey";
ALTER TABLE "drill" RENAME CONSTRAINT "user_draft_creator_id_fkey" TO "drill_creator_id_fkey";
ALTER TABLE "drill" RENAME CONSTRAINT "user_draft_updater_id_fkey" TO "drill_updater_id_fkey";

ALTER INDEX "user_draft_board_id_key" RENAME TO "drill_board_id_key";
ALTER INDEX "user_draft_creator_id_idx" RENAME TO "drill_creator_id_idx";
ALTER INDEX "user_draft_stage_id_idx" RENAME TO "drill_stage_id_idx";
ALTER INDEX "user_draft_updater_id_idx" RENAME TO "drill_updater_id_idx";
ALTER INDEX "user_draft_updated_at_idx" RENAME TO "drill_updated_at_idx";
ALTER INDEX "user_draft_creator_id_stage_id_key" RENAME TO "drill_creator_id_stage_id_key";

UPDATE "permission" SET "name" = 'drill' WHERE "name" = 'user_draft';
UPDATE "dashboard_widget" SET "entity_name" = 'drill' WHERE "entity_name" = 'user_draft';

-- ── 3b. board_node / board_edge permissions ──────────────────────────────────

DELETE FROM "permission" WHERE "name" IN ('board_node', 'board_edge');
DELETE FROM "dashboard_widget" WHERE "entity_name" IN ('board_node', 'board_edge');
