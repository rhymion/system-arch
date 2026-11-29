-- Initial schema: the built-in models of app-generator plus the architecture puzzle
-- (spec/architecture-puzzle-er.md) as of commit 624681e. Generated with
--   prisma migrate diff --from-empty --to-schema <schema at 624681e> --script
-- The audit_log append-only SQL (prisma/sql/) is applied separately by db:apply-audit-log-sql.

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Timezone" AS ENUM ('pacific_pago_pago', 'pacific_honolulu', 'pacific_marquesas', 'america_anchorage', 'america_los_angeles', 'america_denver', 'america_chicago', 'america_mexico_city', 'america_new_york', 'america_toronto', 'america_bogota', 'america_caracas', 'america_st_johns', 'america_sao_paulo', 'america_nuuk', 'atlantic_azores', 'utc', 'europe_london', 'europe_madrid', 'europe_paris', 'europe_berlin', 'europe_rome', 'africa_lagos', 'africa_cairo', 'africa_johannesburg', 'asia_jerusalem', 'europe_istanbul', 'europe_moscow', 'asia_tehran', 'asia_dubai', 'asia_kabul', 'asia_karachi', 'asia_kolkata', 'asia_kathmandu', 'asia_dhaka', 'asia_yangon', 'asia_bangkok', 'asia_jakarta', 'asia_shanghai', 'asia_hong_kong', 'asia_singapore', 'asia_manila', 'australia_perth', 'australia_eucla', 'asia_seoul', 'asia_tokyo', 'australia_adelaide', 'australia_sydney', 'australia_lord_howe', 'pacific_noumea', 'pacific_auckland', 'pacific_chatham', 'pacific_apia', 'pacific_kiritimati');

-- CreateEnum
CREATE TYPE "ApprovalRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'terminal_rejected', 'withdrawn', 'split_invalidated');

-- CreateEnum
CREATE TYPE "ReactionType" AS ENUM ('like', 'love', 'laugh', 'surprised', 'sad');

-- CreateEnum
CREATE TYPE "AttachmentType" AS ENUM ('image', 'file', 'video', 'audio');

-- CreateEnum
CREATE TYPE "DashboardWidgetChartType" AS ENUM ('pie', 'column', 'bar', 'line');

-- CreateEnum
CREATE TYPE "DashboardWidgetStackMode" AS ENUM ('grouped', 'stacked', 'standardized');

-- CreateEnum
CREATE TYPE "DashboardWidgetGroupByBucket" AS ENUM ('day', 'week', 'month', 'quarter', 'year');

-- CreateEnum
CREATE TYPE "BehaviorKind" AS ENUM ('source', 'processor', 'balancer', 'cache', 'queue');

-- CreateEnum
CREATE TYPE "TrafficPatternKind" AS ENUM ('constant', 'spike');

-- CreateEnum
CREATE TYPE "GoalKind" AS ENUM ('success_rate', 'success_rate_after_event', 'max_monthly_cost', 'require_reach');

-- CreateEnum
CREATE TYPE "StageStatus" AS ENUM ('draft', 'published');

-- CreateEnum
CREATE TYPE "StageEventType" AS ENUM ('fail');

-- CreateEnum
CREATE TYPE "BoardKind" AS ENUM ('preplaced', 'check', 'draft', 'cleared');

-- CreateEnum
CREATE TYPE "StageCheckExpected" AS ENUM ('clear', 'fail');

-- CreateTable
CREATE TABLE "tenant" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT,
    "updater_id" TEXT,

    CONSTRAINT "tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT,
    "api_key_hash" TEXT,
    "api_key_issued_at" TIMESTAMP(3),
    "api_key_expires_at" TIMESTAMP(3),
    "email_notifications_enabled" BOOLEAN NOT NULL DEFAULT false,
    "image_id" TEXT,
    "emailVerified" TIMESTAMP(3),
    "tenant_id" TEXT NOT NULL DEFAULT 'default',
    "mfa_secret" TEXT,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "mfa_token_version" INTEGER NOT NULL DEFAULT 0,
    "mfa_last_totp_step" INTEGER,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,
    "anonymized_at" TIMESTAMP(3),
    "invalidated_at" TIMESTAMP(3),

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_setting" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT,
    "business_date" TEXT,
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "timezone" "Timezone" NOT NULL DEFAULT 'utc',
    "scheduled_task_stuck_after_minutes" INTEGER,
    "scheduled_task_recheck_minutes" INTEGER,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "app_setting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permission" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role_id" TEXT,
    "create" BOOLEAN NOT NULL,
    "read" BOOLEAN NOT NULL,
    "update" BOOLEAN NOT NULL,
    "delete" BOOLEAN NOT NULL,
    "import" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvable" (
    "id" TEXT NOT NULL,
    "creator_id" TEXT,
    "approved_at" TIMESTAMPTZ(0),
    "rejection_reason" TEXT,

    CONSTRAINT "approvable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_flow" (
    "id" TEXT NOT NULL,
    "entity_name" TEXT NOT NULL,
    "requestor_role_id" TEXT,
    "approver_role_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "approval_flow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_request" (
    "id" TEXT NOT NULL,
    "approvable_id" TEXT NOT NULL,
    "approval_flow_id" TEXT NOT NULL,
    "status" "ApprovalRequestStatus" NOT NULL DEFAULT 'pending',
    "round_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "approval_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_history" (
    "id" TEXT NOT NULL,
    "approval_request_id" TEXT NOT NULL,
    "pre_status" INTEGER NOT NULL,
    "post_status" INTEGER NOT NULL,
    "message" TEXT,
    "reason_kind" INTEGER,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,

    CONSTRAINT "approval_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commentable" (
    "id" TEXT NOT NULL,

    CONSTRAINT "commentable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comment" (
    "id" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "commentable_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,

    CONSTRAINT "comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reaction" (
    "id" TEXT NOT NULL,
    "type" "ReactionType" NOT NULL,
    "user_id" TEXT NOT NULL,
    "comment_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "reaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachable" (
    "id" TEXT NOT NULL,

    CONSTRAINT "attachable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachment" (
    "id" TEXT NOT NULL,
    "type" "AttachmentType" NOT NULL DEFAULT 'image',
    "order" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "encrypted_original_name" TEXT,
    "name_iv" TEXT,
    "attachable_id" TEXT,
    "uploader_id" TEXT,
    "uploader_organization_id" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "dashboard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dashboard_widget" (
    "id" TEXT NOT NULL,
    "dashboard_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "entity_name" TEXT NOT NULL,
    "chart_type" "DashboardWidgetChartType" NOT NULL DEFAULT 'column',
    "group_by_field" TEXT NOT NULL,
    "stack_mode" "DashboardWidgetStackMode",
    "series_field" TEXT,
    "group_by_bucket" "DashboardWidgetGroupByBucket",
    "timezone" "Timezone" NOT NULL DEFAULT 'utc',
    "filter_field" TEXT,
    "filter_value" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "dashboard_widget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action" TEXT NOT NULL,
    "target_table" TEXT,
    "target_id" TEXT,
    "metadata" JSONB,
    "request_id" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id","created_at")
);

-- CreateTable
CREATE TABLE "audit_log_digest" (
    "id" TEXT NOT NULL,
    "period_start" TIMESTAMPTZ(0) NOT NULL,
    "period_end" TIMESTAMPTZ(0) NOT NULL,
    "row_count" INTEGER NOT NULL,
    "digest" TEXT NOT NULL,
    "previous_digest" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_digest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_key" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "actor_user_id" TEXT NOT NULL,
    "target_entity" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_status" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_key_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mfa_recovery_code" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "used_at" TIMESTAMPTZ(0),
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_recovery_code_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mobile_session" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "device_name" TEXT,
    "last_used_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(0) NOT NULL,
    "revoked_at" TIMESTAMPTZ(0),
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mobile_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "web_session" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(0) NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "web_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "part_type" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role_text" TEXT NOT NULL,
    "behavior_kind" "BehaviorKind" NOT NULL,
    "behavior_params" TEXT NOT NULL DEFAULT '{}',
    "monthly_cost" INTEGER NOT NULL DEFAULT 0,
    "max_outgoing" INTEGER,
    "icon_id" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "part_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_type_real_example" (
    "id" TEXT NOT NULL,
    "part_type_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "part_type_real_example_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chapter" (
    "id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "chapter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stage" (
    "id" TEXT NOT NULL,
    "chapter_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "story" TEXT,
    "grid_cols" INTEGER NOT NULL,
    "grid_rows" INTEGER NOT NULL,
    "ticks" INTEGER NOT NULL,
    "traffic_pattern" "TrafficPatternKind" NOT NULL DEFAULT 'constant',
    "traffic_params" TEXT NOT NULL DEFAULT '{}',
    "unlock_part_type_id" TEXT,
    "preplaced_board_id" TEXT,
    "status" "StageStatus" NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "stage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stage_available_part" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "part_type_id" TEXT NOT NULL,
    "max_count" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "stage_available_part_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stage_event" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "tick" INTEGER NOT NULL,
    "event_type" "StageEventType" NOT NULL DEFAULT 'fail',
    "target_part_type_id" TEXT,
    "target_count" INTEGER,
    "target_node_id" TEXT,
    "recover_at_tick" INTEGER,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "stage_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stage_goal" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "goal_kind" "GoalKind" NOT NULL,
    "numeric_value" DECIMAL(12,4),
    "target_part_type_id" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "stage_goal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "explanation_card" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "explanation_card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "explanation" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "quiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quiz_choice" (
    "id" TEXT NOT NULL,
    "quiz_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "text" TEXT NOT NULL,
    "is_correct" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,

    CONSTRAINT "quiz_choice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "BoardKind" NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "board_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_node" (
    "id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "part_type_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "col" INTEGER NOT NULL,
    "row" INTEGER NOT NULL,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "board_node_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_edge" (
    "id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "from_node_id" TEXT NOT NULL,
    "to_node_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "board_edge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stage_check" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "expected" "StageCheckExpected" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "stage_check_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_stage_progress" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "card_seen_at" TIMESTAMPTZ(0),
    "cleared_at" TIMESTAMPTZ(0),
    "best_cost" INTEGER,
    "cleared_stage_revision" INTEGER,
    "cleared_board_id" TEXT,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "user_stage_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_draft" (
    "id" TEXT NOT NULL,
    "stage_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(0) NOT NULL,
    "creator_id" TEXT NOT NULL,
    "updater_id" TEXT NOT NULL,

    CONSTRAINT "user_draft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_UserRoles" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_UserRoles_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_UserOrganizations" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_UserOrganizations_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_ApprovalFlowOrder" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_ApprovalFlowOrder_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateTable
CREATE TABLE "_PartConnectionRule" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_PartConnectionRule_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "tenant_slug_key" ON "tenant"("slug");

-- CreateIndex
CREATE INDEX "tenant_creator_id_idx" ON "tenant"("creator_id");

-- CreateIndex
CREATE INDEX "tenant_updater_id_idx" ON "tenant"("updater_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "user_image_id_key" ON "user"("image_id");

-- CreateIndex
CREATE INDEX "user_api_key_hash_idx" ON "user"("api_key_hash");

-- CreateIndex
CREATE INDEX "user_creator_id_idx" ON "user"("creator_id");

-- CreateIndex
CREATE INDEX "user_tenant_id_idx" ON "user"("tenant_id");

-- CreateIndex
CREATE INDEX "user_updater_id_idx" ON "user"("updater_id");

-- CreateIndex
CREATE INDEX "user_name_idx" ON "user"("name");

-- CreateIndex
CREATE INDEX "role_name_idx" ON "role"("name");

-- CreateIndex
CREATE INDEX "role_description_idx" ON "role"("description");

-- CreateIndex
CREATE INDEX "role_creator_id_idx" ON "role"("creator_id");

-- CreateIndex
CREATE INDEX "role_updater_id_idx" ON "role"("updater_id");

-- CreateIndex
CREATE INDEX "organization_name_idx" ON "organization"("name");

-- CreateIndex
CREATE INDEX "organization_description_idx" ON "organization"("description");

-- CreateIndex
CREATE INDEX "organization_creator_id_idx" ON "organization"("creator_id");

-- CreateIndex
CREATE INDEX "organization_updater_id_idx" ON "organization"("updater_id");

-- CreateIndex
CREATE INDEX "app_setting_organization_id_idx" ON "app_setting"("organization_id");

-- CreateIndex
CREATE INDEX "app_setting_creator_id_idx" ON "app_setting"("creator_id");

-- CreateIndex
CREATE INDEX "app_setting_updater_id_idx" ON "app_setting"("updater_id");

-- CreateIndex
CREATE INDEX "app_setting_business_date_idx" ON "app_setting"("business_date");

-- CreateIndex
CREATE INDEX "app_setting_is_pinned_idx" ON "app_setting"("is_pinned");

-- CreateIndex
CREATE INDEX "app_setting_timezone_idx" ON "app_setting"("timezone");

-- CreateIndex
CREATE UNIQUE INDEX "app_setting_organization_id_key" ON "app_setting"("organization_id");

-- CreateIndex
CREATE INDEX "permission_creator_id_idx" ON "permission"("creator_id");

-- CreateIndex
CREATE INDEX "permission_role_id_idx" ON "permission"("role_id");

-- CreateIndex
CREATE INDEX "permission_updater_id_idx" ON "permission"("updater_id");

-- CreateIndex
CREATE INDEX "permission_name_idx" ON "permission"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permission_name_role_id_key" ON "permission"("name", "role_id");

-- CreateIndex
CREATE INDEX "approvable_creator_id_idx" ON "approvable"("creator_id");

-- CreateIndex
CREATE INDEX "approval_flow_creator_id_idx" ON "approval_flow"("creator_id");

-- CreateIndex
CREATE INDEX "approval_flow_approver_role_id_idx" ON "approval_flow"("approver_role_id");

-- CreateIndex
CREATE INDEX "approval_flow_requestor_role_id_idx" ON "approval_flow"("requestor_role_id");

-- CreateIndex
CREATE INDEX "approval_flow_updater_id_idx" ON "approval_flow"("updater_id");

-- CreateIndex
CREATE INDEX "approval_flow_entity_name_idx" ON "approval_flow"("entity_name");

-- CreateIndex
CREATE UNIQUE INDEX "approval_flow_entity_name_approver_role_id_key" ON "approval_flow"("entity_name", "approver_role_id");

-- CreateIndex
CREATE INDEX "approval_request_approvable_id_idx" ON "approval_request"("approvable_id");

-- CreateIndex
CREATE INDEX "approval_request_approval_flow_id_idx" ON "approval_request"("approval_flow_id");

-- CreateIndex
CREATE INDEX "approval_request_round_id_idx" ON "approval_request"("round_id");

-- CreateIndex
CREATE INDEX "approval_request_status_idx" ON "approval_request"("status");

-- CreateIndex
CREATE INDEX "approval_history_creator_id_idx" ON "approval_history"("creator_id");

-- CreateIndex
CREATE INDEX "approval_history_approval_request_id_idx" ON "approval_history"("approval_request_id");

-- CreateIndex
CREATE INDEX "comment_creator_id_idx" ON "comment"("creator_id");

-- CreateIndex
CREATE INDEX "comment_commentable_id_idx" ON "comment"("commentable_id");

-- CreateIndex
CREATE INDEX "reaction_user_id_idx" ON "reaction"("user_id");

-- CreateIndex
CREATE INDEX "reaction_comment_id_idx" ON "reaction"("comment_id");

-- CreateIndex
CREATE UNIQUE INDEX "reaction_comment_id_user_id_type_key" ON "reaction"("comment_id", "user_id", "type");

-- CreateIndex
CREATE INDEX "attachment_attachable_id_idx" ON "attachment"("attachable_id");

-- CreateIndex
CREATE INDEX "attachment_uploader_id_idx" ON "attachment"("uploader_id");

-- CreateIndex
CREATE INDEX "dashboard_creator_id_idx" ON "dashboard"("creator_id");

-- CreateIndex
CREATE INDEX "dashboard_updater_id_idx" ON "dashboard"("updater_id");

-- CreateIndex
CREATE INDEX "dashboard_name_idx" ON "dashboard"("name");

-- CreateIndex
CREATE INDEX "dashboard_widget_dashboard_id_idx" ON "dashboard_widget"("dashboard_id");

-- CreateIndex
CREATE INDEX "notification_user_id_read_idx" ON "notification"("user_id", "read");

-- CreateIndex
CREATE INDEX "notification_user_id_created_at_idx" ON "notification"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_log_actor_user_id_idx" ON "audit_log"("actor_user_id");

-- CreateIndex
CREATE INDEX "audit_log_target_table_target_id_idx" ON "audit_log"("target_table", "target_id");

-- CreateIndex
CREATE INDEX "audit_log_created_at_idx" ON "audit_log"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "audit_log_digest_period_start_key" ON "audit_log_digest"("period_start");

-- CreateIndex
CREATE INDEX "idempotency_key_actor_user_id_idx" ON "idempotency_key"("actor_user_id");

-- CreateIndex
CREATE INDEX "idempotency_key_created_at_idx" ON "idempotency_key"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_key_key_actor_user_id_target_entity_key" ON "idempotency_key"("key", "actor_user_id", "target_entity");

-- CreateIndex
CREATE INDEX "mfa_recovery_code_user_id_idx" ON "mfa_recovery_code"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_session_refresh_token_hash_key" ON "mobile_session"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "mobile_session_user_id_idx" ON "mobile_session"("user_id");

-- CreateIndex
CREATE INDEX "web_session_user_id_idx" ON "web_session"("user_id");

-- CreateIndex
CREATE INDEX "web_session_expires_at_idx" ON "web_session"("expires_at");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier", "token");

-- CreateIndex
CREATE UNIQUE INDEX "part_type_icon_id_key" ON "part_type"("icon_id");

-- CreateIndex
CREATE INDEX "part_type_creator_id_idx" ON "part_type"("creator_id");

-- CreateIndex
CREATE INDEX "part_type_updater_id_idx" ON "part_type"("updater_id");

-- CreateIndex
CREATE INDEX "part_type_name_idx" ON "part_type"("name");

-- CreateIndex
CREATE INDEX "part_type_monthly_cost_idx" ON "part_type"("monthly_cost");

-- CreateIndex
CREATE INDEX "part_type_code_idx" ON "part_type"("code");

-- CreateIndex
CREATE INDEX "part_type_real_example_part_type_id_idx" ON "part_type_real_example"("part_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "chapter_sort_order_key" ON "chapter"("sort_order");

-- CreateIndex
CREATE INDEX "chapter_creator_id_idx" ON "chapter"("creator_id");

-- CreateIndex
CREATE INDEX "chapter_updater_id_idx" ON "chapter"("updater_id");

-- CreateIndex
CREATE INDEX "chapter_title_idx" ON "chapter"("title");

-- CreateIndex
CREATE UNIQUE INDEX "stage_code_key" ON "stage"("code");

-- CreateIndex
CREATE INDEX "stage_chapter_id_sort_order_idx" ON "stage"("chapter_id", "sort_order");

-- CreateIndex
CREATE INDEX "stage_unlock_part_type_id_idx" ON "stage"("unlock_part_type_id");

-- CreateIndex
CREATE INDEX "stage_preplaced_board_id_idx" ON "stage"("preplaced_board_id");

-- CreateIndex
CREATE INDEX "stage_creator_id_idx" ON "stage"("creator_id");

-- CreateIndex
CREATE INDEX "stage_updater_id_idx" ON "stage"("updater_id");

-- CreateIndex
CREATE INDEX "stage_title_idx" ON "stage"("title");

-- CreateIndex
CREATE INDEX "stage_available_part_stage_id_idx" ON "stage_available_part"("stage_id");

-- CreateIndex
CREATE INDEX "stage_available_part_part_type_id_idx" ON "stage_available_part"("part_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "stage_available_part_stage_id_part_type_id_key" ON "stage_available_part"("stage_id", "part_type_id");

-- CreateIndex
CREATE INDEX "stage_event_stage_id_idx" ON "stage_event"("stage_id");

-- CreateIndex
CREATE INDEX "stage_event_target_part_type_id_idx" ON "stage_event"("target_part_type_id");

-- CreateIndex
CREATE INDEX "stage_event_target_node_id_idx" ON "stage_event"("target_node_id");

-- CreateIndex
CREATE INDEX "stage_goal_stage_id_idx" ON "stage_goal"("stage_id");

-- CreateIndex
CREATE INDEX "stage_goal_target_part_type_id_idx" ON "stage_goal"("target_part_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "stage_goal_stage_id_goal_kind_key" ON "stage_goal"("stage_id", "goal_kind");

-- CreateIndex
CREATE UNIQUE INDEX "explanation_card_stage_id_key" ON "explanation_card"("stage_id");

-- CreateIndex
CREATE INDEX "explanation_card_creator_id_idx" ON "explanation_card"("creator_id");

-- CreateIndex
CREATE INDEX "explanation_card_updater_id_idx" ON "explanation_card"("updater_id");

-- CreateIndex
CREATE INDEX "explanation_card_title_idx" ON "explanation_card"("title");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_stage_id_key" ON "quiz"("stage_id");

-- CreateIndex
CREATE INDEX "quiz_creator_id_idx" ON "quiz"("creator_id");

-- CreateIndex
CREATE INDEX "quiz_updater_id_idx" ON "quiz"("updater_id");

-- CreateIndex
CREATE INDEX "quiz_question_idx" ON "quiz"("question");

-- CreateIndex
CREATE INDEX "quiz_choice_quiz_id_idx" ON "quiz_choice"("quiz_id");

-- CreateIndex
CREATE INDEX "board_creator_id_idx" ON "board"("creator_id");

-- CreateIndex
CREATE INDEX "board_updater_id_idx" ON "board"("updater_id");

-- CreateIndex
CREATE INDEX "board_name_idx" ON "board"("name");

-- CreateIndex
CREATE INDEX "board_node_board_id_col_row_idx" ON "board_node"("board_id", "col", "row");

-- CreateIndex
CREATE INDEX "board_node_part_type_id_idx" ON "board_node"("part_type_id");

-- CreateIndex
CREATE INDEX "board_node_creator_id_idx" ON "board_node"("creator_id");

-- CreateIndex
CREATE INDEX "board_node_updater_id_idx" ON "board_node"("updater_id");

-- CreateIndex
CREATE INDEX "board_node_name_idx" ON "board_node"("name");

-- CreateIndex
CREATE INDEX "board_edge_board_id_idx" ON "board_edge"("board_id");

-- CreateIndex
CREATE INDEX "board_edge_from_node_id_idx" ON "board_edge"("from_node_id");

-- CreateIndex
CREATE INDEX "board_edge_to_node_id_idx" ON "board_edge"("to_node_id");

-- CreateIndex
CREATE INDEX "board_edge_creator_id_idx" ON "board_edge"("creator_id");

-- CreateIndex
CREATE INDEX "board_edge_updater_id_idx" ON "board_edge"("updater_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_edge_board_id_from_node_id_to_node_id_key" ON "board_edge"("board_id", "from_node_id", "to_node_id");

-- CreateIndex
CREATE UNIQUE INDEX "stage_check_board_id_key" ON "stage_check"("board_id");

-- CreateIndex
CREATE INDEX "stage_check_stage_id_idx" ON "stage_check"("stage_id");

-- CreateIndex
CREATE INDEX "stage_check_creator_id_idx" ON "stage_check"("creator_id");

-- CreateIndex
CREATE INDEX "stage_check_updater_id_idx" ON "stage_check"("updater_id");

-- CreateIndex
CREATE INDEX "user_stage_progress_creator_id_idx" ON "user_stage_progress"("creator_id");

-- CreateIndex
CREATE INDEX "user_stage_progress_stage_id_idx" ON "user_stage_progress"("stage_id");

-- CreateIndex
CREATE INDEX "user_stage_progress_cleared_board_id_idx" ON "user_stage_progress"("cleared_board_id");

-- CreateIndex
CREATE INDEX "user_stage_progress_updater_id_idx" ON "user_stage_progress"("updater_id");

-- CreateIndex
CREATE INDEX "user_stage_progress_cleared_at_idx" ON "user_stage_progress"("cleared_at");

-- CreateIndex
CREATE INDEX "user_stage_progress_best_cost_idx" ON "user_stage_progress"("best_cost");

-- CreateIndex
CREATE UNIQUE INDEX "user_stage_progress_creator_id_stage_id_key" ON "user_stage_progress"("creator_id", "stage_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_draft_board_id_key" ON "user_draft"("board_id");

-- CreateIndex
CREATE INDEX "user_draft_creator_id_idx" ON "user_draft"("creator_id");

-- CreateIndex
CREATE INDEX "user_draft_stage_id_idx" ON "user_draft"("stage_id");

-- CreateIndex
CREATE INDEX "user_draft_updater_id_idx" ON "user_draft"("updater_id");

-- CreateIndex
CREATE INDEX "user_draft_updated_at_idx" ON "user_draft"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_draft_creator_id_stage_id_key" ON "user_draft"("creator_id", "stage_id");

-- CreateIndex
CREATE INDEX "_UserRoles_B_index" ON "_UserRoles"("B");

-- CreateIndex
CREATE INDEX "_UserOrganizations_B_index" ON "_UserOrganizations"("B");

-- CreateIndex
CREATE INDEX "_ApprovalFlowOrder_B_index" ON "_ApprovalFlowOrder"("B");

-- CreateIndex
CREATE INDEX "_PartConnectionRule_B_index" ON "_PartConnectionRule"("B");

-- AddForeignKey
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tenant" ADD CONSTRAINT "tenant_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user" ADD CONSTRAINT "user_image_id_fkey" FOREIGN KEY ("image_id") REFERENCES "attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user" ADD CONSTRAINT "user_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user" ADD CONSTRAINT "user_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user" ADD CONSTRAINT "user_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role" ADD CONSTRAINT "role_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role" ADD CONSTRAINT "role_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization" ADD CONSTRAINT "organization_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization" ADD CONSTRAINT "organization_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_setting" ADD CONSTRAINT "app_setting_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_setting" ADD CONSTRAINT "app_setting_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "app_setting" ADD CONSTRAINT "app_setting_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permission" ADD CONSTRAINT "permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permission" ADD CONSTRAINT "permission_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permission" ADD CONSTRAINT "permission_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvable" ADD CONSTRAINT "approvable_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_flow" ADD CONSTRAINT "approval_flow_requestor_role_id_fkey" FOREIGN KEY ("requestor_role_id") REFERENCES "role"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_flow" ADD CONSTRAINT "approval_flow_approver_role_id_fkey" FOREIGN KEY ("approver_role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_flow" ADD CONSTRAINT "approval_flow_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_flow" ADD CONSTRAINT "approval_flow_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_request" ADD CONSTRAINT "approval_request_approvable_id_fkey" FOREIGN KEY ("approvable_id") REFERENCES "approvable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_request" ADD CONSTRAINT "approval_request_approval_flow_id_fkey" FOREIGN KEY ("approval_flow_id") REFERENCES "approval_flow"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_history" ADD CONSTRAINT "approval_history_approval_request_id_fkey" FOREIGN KEY ("approval_request_id") REFERENCES "approval_request"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_history" ADD CONSTRAINT "approval_history_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_commentable_id_fkey" FOREIGN KEY ("commentable_id") REFERENCES "commentable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reaction" ADD CONSTRAINT "reaction_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reaction" ADD CONSTRAINT "reaction_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_attachable_id_fkey" FOREIGN KEY ("attachable_id") REFERENCES "attachable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachment" ADD CONSTRAINT "attachment_uploader_id_fkey" FOREIGN KEY ("uploader_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard" ADD CONSTRAINT "dashboard_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard" ADD CONSTRAINT "dashboard_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dashboard_widget" ADD CONSTRAINT "dashboard_widget_dashboard_id_fkey" FOREIGN KEY ("dashboard_id") REFERENCES "dashboard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification" ADD CONSTRAINT "notification_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_key" ADD CONSTRAINT "idempotency_key_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mfa_recovery_code" ADD CONSTRAINT "mfa_recovery_code_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mobile_session" ADD CONSTRAINT "mobile_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "web_session" ADD CONSTRAINT "web_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_type" ADD CONSTRAINT "part_type_icon_id_fkey" FOREIGN KEY ("icon_id") REFERENCES "attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_type" ADD CONSTRAINT "part_type_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_type" ADD CONSTRAINT "part_type_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_type_real_example" ADD CONSTRAINT "part_type_real_example_part_type_id_fkey" FOREIGN KEY ("part_type_id") REFERENCES "part_type"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chapter" ADD CONSTRAINT "chapter_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chapter" ADD CONSTRAINT "chapter_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage" ADD CONSTRAINT "stage_chapter_id_fkey" FOREIGN KEY ("chapter_id") REFERENCES "chapter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage" ADD CONSTRAINT "stage_unlock_part_type_id_fkey" FOREIGN KEY ("unlock_part_type_id") REFERENCES "part_type"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage" ADD CONSTRAINT "stage_preplaced_board_id_fkey" FOREIGN KEY ("preplaced_board_id") REFERENCES "board"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage" ADD CONSTRAINT "stage_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage" ADD CONSTRAINT "stage_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_available_part" ADD CONSTRAINT "stage_available_part_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_available_part" ADD CONSTRAINT "stage_available_part_part_type_id_fkey" FOREIGN KEY ("part_type_id") REFERENCES "part_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_event" ADD CONSTRAINT "stage_event_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_event" ADD CONSTRAINT "stage_event_target_part_type_id_fkey" FOREIGN KEY ("target_part_type_id") REFERENCES "part_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_event" ADD CONSTRAINT "stage_event_target_node_id_fkey" FOREIGN KEY ("target_node_id") REFERENCES "board_node"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_goal" ADD CONSTRAINT "stage_goal_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_goal" ADD CONSTRAINT "stage_goal_target_part_type_id_fkey" FOREIGN KEY ("target_part_type_id") REFERENCES "part_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "explanation_card" ADD CONSTRAINT "explanation_card_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "explanation_card" ADD CONSTRAINT "explanation_card_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "explanation_card" ADD CONSTRAINT "explanation_card_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz" ADD CONSTRAINT "quiz_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz" ADD CONSTRAINT "quiz_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz" ADD CONSTRAINT "quiz_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quiz_choice" ADD CONSTRAINT "quiz_choice_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board" ADD CONSTRAINT "board_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board" ADD CONSTRAINT "board_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_node" ADD CONSTRAINT "board_node_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_node" ADD CONSTRAINT "board_node_part_type_id_fkey" FOREIGN KEY ("part_type_id") REFERENCES "part_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_node" ADD CONSTRAINT "board_node_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_node" ADD CONSTRAINT "board_node_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_edge" ADD CONSTRAINT "board_edge_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_edge" ADD CONSTRAINT "board_edge_from_node_id_fkey" FOREIGN KEY ("from_node_id") REFERENCES "board_node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_edge" ADD CONSTRAINT "board_edge_to_node_id_fkey" FOREIGN KEY ("to_node_id") REFERENCES "board_node"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_edge" ADD CONSTRAINT "board_edge_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_edge" ADD CONSTRAINT "board_edge_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_check" ADD CONSTRAINT "stage_check_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_check" ADD CONSTRAINT "stage_check_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_check" ADD CONSTRAINT "stage_check_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stage_check" ADD CONSTRAINT "stage_check_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_stage_progress" ADD CONSTRAINT "user_stage_progress_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_stage_progress" ADD CONSTRAINT "user_stage_progress_cleared_board_id_fkey" FOREIGN KEY ("cleared_board_id") REFERENCES "board"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_stage_progress" ADD CONSTRAINT "user_stage_progress_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_stage_progress" ADD CONSTRAINT "user_stage_progress_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_draft" ADD CONSTRAINT "user_draft_stage_id_fkey" FOREIGN KEY ("stage_id") REFERENCES "stage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_draft" ADD CONSTRAINT "user_draft_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "board"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_draft" ADD CONSTRAINT "user_draft_creator_id_fkey" FOREIGN KEY ("creator_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_draft" ADD CONSTRAINT "user_draft_updater_id_fkey" FOREIGN KEY ("updater_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_UserRoles" ADD CONSTRAINT "_UserRoles_A_fkey" FOREIGN KEY ("A") REFERENCES "role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_UserRoles" ADD CONSTRAINT "_UserRoles_B_fkey" FOREIGN KEY ("B") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_UserOrganizations" ADD CONSTRAINT "_UserOrganizations_A_fkey" FOREIGN KEY ("A") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_UserOrganizations" ADD CONSTRAINT "_UserOrganizations_B_fkey" FOREIGN KEY ("B") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ApprovalFlowOrder" ADD CONSTRAINT "_ApprovalFlowOrder_A_fkey" FOREIGN KEY ("A") REFERENCES "approval_flow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ApprovalFlowOrder" ADD CONSTRAINT "_ApprovalFlowOrder_B_fkey" FOREIGN KEY ("B") REFERENCES "approval_flow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PartConnectionRule" ADD CONSTRAINT "_PartConnectionRule_A_fkey" FOREIGN KEY ("A") REFERENCES "part_type"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_PartConnectionRule" ADD CONSTRAINT "_PartConnectionRule_B_fkey" FOREIGN KEY ("B") REFERENCES "part_type"("id") ON DELETE CASCADE ON UPDATE CASCADE;

