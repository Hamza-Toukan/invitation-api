CREATE TYPE "RsvpReminderStatus" AS ENUM ('SCHEDULED', 'RUNNING', 'FINISHED', 'SKIPPED');
CREATE TYPE "RsvpReminderAttemptStatus" AS ENUM ('SENDING', 'SENT', 'FAILED', 'UNKNOWN', 'SKIPPED');

CREATE TABLE "rsvp_reminders" (
    "id" UUID NOT NULL PRIMARY KEY,
    "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "send_at" TIMESTAMP(3) NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "RsvpReminderStatus" NOT NULL DEFAULT 'SCHEDULED'
);
CREATE UNIQUE INDEX "rsvp_reminders_event_id_key" ON "rsvp_reminders"("event_id");
CREATE INDEX "rsvp_reminders_status_send_at_idx" ON "rsvp_reminders"("status", "send_at");

CREATE TABLE "rsvp_reminder_attempts" (
    "reminder_id" UUID NOT NULL REFERENCES "rsvp_reminders"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "guest_id" UUID NOT NULL REFERENCES "guests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "claimed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "RsvpReminderAttemptStatus" NOT NULL DEFAULT 'SENDING',
    "message_id" TEXT,
    PRIMARY KEY ("reminder_id", "guest_id")
);
CREATE INDEX "rsvp_reminder_attempts_guest_id_idx" ON "rsvp_reminder_attempts"("guest_id");
