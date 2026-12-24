CREATE TYPE "InvitationDispatchStatus" AS ENUM ('QUEUED','SENDING','SENT','DELIVERED','READ','FAILED','UNKNOWN','SKIPPED');
CREATE TABLE "invitation_dispatches" (
    "id" UUID NOT NULL PRIMARY KEY,
    "guest_id" UUID NOT NULL REFERENCES "guests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "status" "InvitationDispatchStatus" NOT NULL DEFAULT 'QUEUED',
    "queued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,
    "message_id" TEXT,
    "error" TEXT
);
CREATE UNIQUE INDEX "invitation_dispatches_guest_id_key" ON "invitation_dispatches"("guest_id");
CREATE INDEX "invitation_dispatches_status_queued_at_idx" ON "invitation_dispatches"("status", "queued_at");
