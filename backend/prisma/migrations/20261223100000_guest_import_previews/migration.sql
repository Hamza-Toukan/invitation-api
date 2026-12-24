CREATE TABLE "guest_import_previews" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "host_id" UUID NOT NULL,
    "rows" JSONB,
    "imported_count" INTEGER,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "guest_import_previews_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "guest_import_previews_event_id_fkey"
        FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "guest_import_previews_event_id_idx" ON "guest_import_previews"("event_id");
CREATE INDEX "guest_import_previews_expires_at_idx" ON "guest_import_previews"("expires_at");
