BEGIN;

ALTER TABLE "invitation_dispatches" ADD COLUMN "attempt_id" UUID;
UPDATE "invitation_dispatches" SET "attempt_id" = "id";
ALTER TABLE "invitation_dispatches" ALTER COLUMN "attempt_id" SET NOT NULL;
CREATE UNIQUE INDEX "invitation_dispatches_attempt_id_key" ON "invitation_dispatches"("attempt_id");

CREATE TABLE "invitation_dispatch_attempts" (
    "id" UUID NOT NULL,
    "dispatch_id" UUID NOT NULL,
    "queued_at" TIMESTAMP(3) NOT NULL,
    "failed_at" TIMESTAMP(3) NOT NULL,
    "message_id" TEXT,
    "error" TEXT,
    CONSTRAINT "invitation_dispatch_attempts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "invitation_dispatch_attempts_dispatch_id_fkey"
        FOREIGN KEY ("dispatch_id") REFERENCES "invitation_dispatches"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "invitation_dispatch_attempts_dispatch_id_failed_at_idx"
    ON "invitation_dispatch_attempts"("dispatch_id", "failed_at");

COMMIT;
