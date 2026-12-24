BEGIN;

CREATE TYPE "CoordinatorPermission" AS ENUM ('GUESTS_READ', 'GUESTS_WRITE', 'GUESTS_DELETE', 'RSVP_READ', 'RSVP_WRITE');

CREATE TABLE "event_coordinators" (
    "event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "permissions" "CoordinatorPermission"[] NOT NULL,
    "added_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "event_coordinators_pkey" PRIMARY KEY ("event_id", "user_id"),
    CONSTRAINT "event_coordinators_permissions_check" CHECK (cardinality("permissions") > 0),
    CONSTRAINT "event_coordinators_event_id_fkey"
        FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "event_coordinators_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "event_coordinators_user_id_idx" ON "event_coordinators"("user_id");

COMMIT;
