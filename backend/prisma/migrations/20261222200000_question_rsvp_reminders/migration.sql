ALTER TYPE "RsvpReminderKind" ADD VALUE 'QUESTION';

BEGIN;

ALTER TABLE "rsvp_reminders" ADD COLUMN "question_id" UUID;
CREATE UNIQUE INDEX "rsvp_questions_id_event_id_key" ON "rsvp_questions"("id", "event_id");
ALTER TABLE "rsvp_reminders" ADD CONSTRAINT "rsvp_reminders_question_id_event_id_fkey"
    FOREIGN KEY ("question_id", "event_id") REFERENCES "rsvp_questions"("id", "event_id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "rsvp_reminders" ADD CONSTRAINT "rsvp_reminders_question_kind_check"
    CHECK (("kind"::text = 'QUESTION') = ("question_id" IS NOT NULL));

CREATE UNIQUE INDEX "rsvp_reminders_question_id_event_id_key"
    ON "rsvp_reminders"("question_id", "event_id");
CREATE UNIQUE INDEX "rsvp_reminders_event_kind_without_question_key"
    ON "rsvp_reminders"("event_id", "kind") WHERE "question_id" IS NULL;
DROP INDEX "rsvp_reminders_event_id_kind_key";

COMMIT;
