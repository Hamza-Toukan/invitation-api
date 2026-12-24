CREATE TABLE "event_reception_members" (
    "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("event_id", "user_id")
);
CREATE INDEX "event_reception_members_user_id_idx" ON "event_reception_members"("user_id");

-- Keep the first check-in record when the guest or operator account is removed.
CREATE TABLE "reception_check_ins" (
    "guest_id" UUID NOT NULL PRIMARY KEY,
    "event_id" UUID NOT NULL REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "actor_id" UUID NOT NULL,
    "actor_name" TEXT,
    "guest_name" TEXT NOT NULL,
    "checked_in_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "reception_check_ins_event_id_checked_in_at_guest_id_idx"
ON "reception_check_ins"("event_id", "checked_in_at", "guest_id");
