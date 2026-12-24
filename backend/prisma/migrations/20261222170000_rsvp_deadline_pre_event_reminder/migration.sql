BEGIN;

ALTER TABLE "events" ADD COLUMN "rsvp_reply_deadline" TIMESTAMP(3);

CREATE TYPE "RsvpReminderKind" AS ENUM ('RSVP', 'PRE_EVENT');
ALTER TABLE "rsvp_reminders" ADD COLUMN "kind" "RsvpReminderKind" NOT NULL DEFAULT 'RSVP';
CREATE UNIQUE INDEX "rsvp_reminders_event_id_kind_key" ON "rsvp_reminders"("event_id", "kind");
DROP INDEX "rsvp_reminders_event_id_key";

COMMIT;
