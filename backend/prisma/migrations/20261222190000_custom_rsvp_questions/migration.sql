BEGIN;

CREATE TYPE "RsvpQuestionType" AS ENUM ('TEXT', 'SINGLE_CHOICE', 'YES_NO');

CREATE TABLE "rsvp_questions" (
    "id" UUID NOT NULL PRIMARY KEY,
    "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "label" TEXT NOT NULL,
    "type" "RsvpQuestionType" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT FALSE,
    "options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archived_at" TIMESTAMP(3)
);
CREATE INDEX "rsvp_questions_event_id_archived_at_created_at_idx"
ON "rsvp_questions"("event_id", "archived_at", "created_at");

CREATE TABLE "rsvp_answers" (
    "guest_id" UUID NOT NULL REFERENCES "guests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "question_id" UUID NOT NULL REFERENCES "rsvp_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "value" TEXT NOT NULL,
    PRIMARY KEY ("guest_id", "question_id")
);
CREATE INDEX "rsvp_answers_question_id_idx" ON "rsvp_answers"("question_id");

COMMIT;
