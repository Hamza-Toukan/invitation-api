CREATE TABLE "invitation_previews" (
    "event_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "invitation_previews_pkey" PRIMARY KEY ("event_id"),
    CONSTRAINT "invitation_previews_event_id_fkey"
        FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "invitation_previews_token_hash_key" ON "invitation_previews"("token_hash");
