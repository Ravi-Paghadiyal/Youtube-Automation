-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('youtube', 'instagram');

-- CreateEnum
CREATE TYPE "AccountHealth" AS ENUM ('ok', 'expiring', 'reconnect_needed');

-- CreateEnum
CREATE TYPE "MediaSource" AS ENUM ('upload', 'kit');

-- CreateEnum
CREATE TYPE "TargetStatus" AS ENUM ('draft', 'scheduled', 'uploading', 'processing', 'published', 'failed');

-- CreateEnum
CREATE TYPE "AudioMode" AS ENUM ('original', 'mix', 'ig_library');

-- CreateEnum
CREATE TYPE "LicenseType" AS ENUM ('own', 'paid_library', 'youtube_standard', 'youtube_cc_by', 'meta_sound_collection', 'ig_library', 'copyrighted');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'admin',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social_accounts" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "avatar_url" TEXT,
    "access_token_enc" TEXT NOT NULL,
    "refresh_token_enc" TEXT,
    "token_type" TEXT NOT NULL DEFAULT 'oauth_refresh',
    "is_testing_app" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMP(3),
    "refresh_token_expires_at" TIMESTAMP(3),
    "last_refreshed_at" TIMESTAMP(3),
    "last_error" TEXT,
    "status" "AccountHealth" NOT NULL DEFAULT 'ok',
    "default_slot_ist" TEXT NOT NULL DEFAULT '19:30',
    "metadata_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "social_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "duration_sec" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "checksum" TEXT,
    "source" "MediaSource" NOT NULL,
    "kit_reel_name" TEXT,
    "hook_line" TEXT,
    "suggested_copy_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "posts" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "caption" TEXT NOT NULL,
    "hashtags" TEXT[],
    "media_id" TEXT NOT NULL,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_targets" (
    "id" TEXT NOT NULL,
    "post_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "options_json" JSONB,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "status" "TargetStatus" NOT NULL DEFAULT 'draft',
    "current_step" TEXT,
    "platform_video_id" TEXT,
    "ig_container_id" TEXT,
    "ig_media_id" TEXT,
    "permalink" TEXT,
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "audio_mode" "AudioMode" NOT NULL DEFAULT 'original',
    "music_track_id" TEXT,
    "ig_audio_id" TEXT,
    "audio_start_sec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "audio_end_sec" DOUBLE PRECISION,
    "fade_in_sec" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "fade_out_sec" DOUBLE PRECISION NOT NULL DEFAULT 1.5,
    "ducking" BOOLEAN NOT NULL DEFAULT true,
    "audio_volume" INTEGER NOT NULL DEFAULT 100,
    "video_volume" INTEGER NOT NULL DEFAULT 100,
    "rendered_variant_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "post_targets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "music_tracks" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "license_type" "LicenseType" NOT NULL,
    "allowed_platforms" "Platform"[],
    "attribution_text" TEXT,
    "duration_sec" INTEGER NOT NULL,
    "bpm" INTEGER NOT NULL DEFAULT 90,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "music_tracks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job_logs" (
    "id" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "details_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "job_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quota_usage" (
    "id" TEXT NOT NULL,
    "date_key" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "project_or_account_key" TEXT NOT NULL,
    "units_used" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quota_usage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "metrics" (
    "id" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "hours_since_publish" INTEGER NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "reach" INTEGER NOT NULL DEFAULT 0,
    "likes" INTEGER NOT NULL DEFAULT 0,
    "comments" INTEGER NOT NULL DEFAULT 0,
    "shares" INTEGER NOT NULL DEFAULT 0,
    "saves" INTEGER NOT NULL DEFAULT 0,
    "watch_time_sec" INTEGER NOT NULL DEFAULT 0,
    "captured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audience_activity" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "hour_ist" INTEGER NOT NULL,
    "value" INTEGER NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "audience_activity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "kit_dir" TEXT NOT NULL DEFAULT '',
    "default_yt_privacy" TEXT NOT NULL DEFAULT 'private',
    "youtube_slot_ist" TEXT NOT NULL DEFAULT '18:00',
    "instagram_slot_ist" TEXT NOT NULL DEFAULT '19:30',
    "weekend_slot_ist" TEXT NOT NULL DEFAULT '20:30',
    "alerts_telegram_enabled" BOOLEAN NOT NULL DEFAULT false,
    "alerts_telegram_handle" TEXT NOT NULL DEFAULT '',
    "alerts_email_enabled" BOOLEAN NOT NULL DEFAULT false,
    "alerts_email_address" TEXT NOT NULL DEFAULT '',
    "autopilot_enabled" BOOLEAN NOT NULL DEFAULT false,
    "autopilot_approve_first" BOOLEAN NOT NULL DEFAULT true,
    "missed_job_policy" TEXT NOT NULL DEFAULT 'run_late',
    "missed_grace_minutes" INTEGER NOT NULL DEFAULT 120,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "social_accounts_platform_external_id_key" ON "social_accounts"("platform", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_storage_key_key" ON "media_assets"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "quota_usage_date_key_platform_project_or_account_key_key" ON "quota_usage"("date_key", "platform", "project_or_account_key");

-- CreateIndex
CREATE UNIQUE INDEX "metrics_target_id_hours_since_publish_key" ON "metrics"("target_id", "hours_since_publish");

-- CreateIndex
CREATE UNIQUE INDEX "audience_activity_account_id_weekday_hour_ist_key" ON "audience_activity"("account_id", "weekday", "hour_ist");

-- AddForeignKey
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "posts" ADD CONSTRAINT "posts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_targets" ADD CONSTRAINT "post_targets_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_targets" ADD CONSTRAINT "post_targets_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "social_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_targets" ADD CONSTRAINT "post_targets_music_track_id_fkey" FOREIGN KEY ("music_track_id") REFERENCES "music_tracks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job_logs" ADD CONSTRAINT "job_logs_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "post_targets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "metrics" ADD CONSTRAINT "metrics_target_id_fkey" FOREIGN KEY ("target_id") REFERENCES "post_targets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audience_activity" ADD CONSTRAINT "audience_activity_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "social_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

