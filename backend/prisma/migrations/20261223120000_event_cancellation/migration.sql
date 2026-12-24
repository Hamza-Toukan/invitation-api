BEGIN;

ALTER TYPE "EventStatus" ADD VALUE 'CANCELLED';
ALTER TYPE "RsvpReminderStatus" ADD VALUE 'CANCELLED';
CREATE TYPE "EventUpdateKind" AS ENUM ('SCHEDULE_CHANGE', 'CANCELLATION');

ALTER TABLE "event_schedule_changes"
    ADD COLUMN "kind" "EventUpdateKind" NOT NULL DEFAULT 'SCHEDULE_CHANGE',
    ADD COLUMN "notice" TEXT;

CREATE TABLE "event_cancellations" (
    "event_id" UUID NOT NULL,
    "preview_id" UUID NOT NULL,
    "schedule_revision" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "message" TEXT NOT NULL,
    "notify_guests" BOOLEAN NOT NULL,
    "preview_recipients" JSONB NOT NULL,
    "confirmed_at" TIMESTAMP(3),
    "stopped_reminders" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "event_cancellations_pkey" PRIMARY KEY ("event_id"),
    CONSTRAINT "event_cancellations_event_id_fkey"
        FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
