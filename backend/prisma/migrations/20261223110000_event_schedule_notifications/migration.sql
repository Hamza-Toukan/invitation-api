BEGIN;

CREATE TYPE "EventUpdateAudience" AS ENUM ('ACCEPTED', 'NON_DECLINED');
ALTER TABLE "events" ADD COLUMN "schedule_revision" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "event_schedule_changes" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "event_title" TEXT NOT NULL,
    "event_date" TIMESTAMP(3) NOT NULL,
    "location_name" TEXT,
    "location_url" TEXT,
    "date_changed" BOOLEAN NOT NULL,
    "location_changed" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "preview_id" UUID,
    "preview_expires_at" TIMESTAMP(3),
    "audience" "EventUpdateAudience",
    "preview_recipients" JSONB,
    "confirmed_at" TIMESTAMP(3),
    "queued_count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "event_schedule_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "event_schedule_changes_event_id_fkey"
        FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "event_schedule_changes_event_id_revision_key" ON "event_schedule_changes"("event_id", "revision");

CREATE TABLE "event_update_deliveries" (
    "id" UUID NOT NULL,
    "change_id" UUID NOT NULL,
    "guest_id" UUID NOT NULL,
    "guest_name" TEXT NOT NULL,
    "phone_number" TEXT NOT NULL,
    "status" "InvitationDispatchStatus" NOT NULL DEFAULT 'QUEUED',
    "queued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "message_id" TEXT,
    "error" TEXT,
    CONSTRAINT "event_update_deliveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "event_update_deliveries_change_id_fkey"
        FOREIGN KEY ("change_id") REFERENCES "event_schedule_changes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "event_update_deliveries_change_id_phone_number_key" ON "event_update_deliveries"("change_id", "phone_number");
CREATE INDEX "event_update_deliveries_status_queued_at_idx" ON "event_update_deliveries"("status", "queued_at");

COMMIT;
