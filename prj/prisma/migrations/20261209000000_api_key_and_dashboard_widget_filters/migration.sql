-- Follows the app-generator submodule bump (prisma/sql/*.sql templates):
--   1. user.api_key_hash (one key per user) -> api_key (several keys per user, optionally limited
--      to roles), plus audit_log.api_key_id. Issue #1124, prisma/sql/api_key_multi_migration.sql.
--   2. dashboard_widget.filter_field / filter_value -> filter_conditions (JSON list of conditions).
--      Issue #907, prisma/sql/dashboard_widget_filter_conditions_migration.sql.
--   3. dashboard_widget.aggregate (count | sum) and value_field. Issue #1473 (no upstream template;
--      DDL as `prisma migrate diff` prints it).
-- Data is moved before the old columns are dropped, so existing API keys keep authenticating and
-- existing widget filters keep filtering. The statements of each template are copied verbatim,
-- without their own BEGIN/COMMIT; the whole file runs as one transaction.

BEGIN;

-- ---- 1. api_key (Issue #1124) ----

CREATE TABLE "api_key" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "key_hint" TEXT NOT NULL,
    "restricted" BOOLEAN NOT NULL DEFAULT false,
    "issued_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(0),

    CONSTRAINT "api_key_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "_ApiKeyRoles" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ApiKeyRoles_AB_pkey" PRIMARY KEY ("A","B")
);

CREATE UNIQUE INDEX "api_key_key_hash_key" ON "api_key"("key_hash");
CREATE INDEX "api_key_user_id_idx" ON "api_key"("user_id");
CREATE INDEX "_ApiKeyRoles_B_index" ON "_ApiKeyRoles"("B");

ALTER TABLE "api_key" ADD CONSTRAINT "api_key_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ApiKeyRoles" ADD CONSTRAINT "_ApiKeyRoles_A_fkey" FOREIGN KEY ("A") REFERENCES "api_key"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_ApiKeyRoles" ADD CONSTRAINT "_ApiKeyRoles_B_fkey" FOREIGN KEY ("B") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- One key per user that has one. A key of an erased user is not carried over
-- (anonymizeUser() cleared it; a non-empty value there would be stale).
INSERT INTO "api_key" ("id", "user_id", "name", "key_hash", "key_hint", "restricted", "issued_at", "expires_at")
SELECT 'migrated_' || "id", "id", 'Default', "api_key_hash", '(migrated)', false,
       COALESCE("api_key_issued_at", CURRENT_TIMESTAMP), "api_key_expires_at"
FROM "user"
WHERE "api_key_hash" IS NOT NULL AND "api_key_hash" <> '' AND "anonymized_at" IS NULL;

DROP INDEX IF EXISTS "user_api_key_hash_idx";
ALTER TABLE "user" DROP COLUMN "api_key_expires_at",
DROP COLUMN "api_key_hash",
DROP COLUMN "api_key_issued_at";

-- The API key a request authenticated with, on each audit row written from now on.
ALTER TABLE "audit_log" ADD COLUMN "api_key_id" TEXT;


-- ---- 2. dashboard_widget.filter_conditions (Issue #907) ----

ALTER TABLE "dashboard_widget" ADD COLUMN "filter_conditions" JSONB NOT NULL DEFAULT '[]';

UPDATE "dashboard_widget"
SET "filter_conditions" = jsonb_build_array(
  jsonb_build_object('field', "filter_field", 'operator', 'equals', 'value', "filter_value")
)
WHERE "filter_field" IS NOT NULL AND "filter_field" <> ''
  AND "filter_value" IS NOT NULL AND "filter_value" <> '';

ALTER TABLE "dashboard_widget" DROP COLUMN "filter_field",
DROP COLUMN "filter_value";


-- ---- 3. dashboard_widget.aggregate / value_field (Issue #1473) ----
CREATE TYPE "DashboardWidgetAggregate" AS ENUM ('count', 'sum');

ALTER TABLE "dashboard_widget" ADD COLUMN "aggregate" "DashboardWidgetAggregate" NOT NULL DEFAULT 'count',
ADD COLUMN "value_field" TEXT;

COMMIT;
