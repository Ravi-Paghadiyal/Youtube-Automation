ALTER TABLE "app_settings"
ADD COLUMN IF NOT EXISTS "autopilot_max_per_day" INTEGER NOT NULL DEFAULT 2;
