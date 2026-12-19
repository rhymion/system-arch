-- Follows the app-generator submodule bump to 9.0.0: user.home_preferences, the user's own
-- display settings for the signed-in top page (Issue #1517). Every existing user starts with
-- '{}', which means the x-home defaults; no data step is needed.
-- (9.0.0's dashboard_widget.aggregate / value_field are already in 20261209000000.)
ALTER TABLE "user" ADD COLUMN "home_preferences" JSONB NOT NULL DEFAULT '{}';
