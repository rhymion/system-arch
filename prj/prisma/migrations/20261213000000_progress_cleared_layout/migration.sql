-- user_stage_progress.solution is named cleared_layout again. The one-word name worked around a
-- generator bug (a snake_case x-custom-component field passed to the view page by its camelCase
-- name), fixed upstream in rhymion/app-generator#1503.
ALTER TABLE "user_stage_progress" RENAME COLUMN "solution" TO "cleared_layout";
