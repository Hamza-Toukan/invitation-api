CREATE TABLE "invitation_designs" (
    "event_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "draft_config" JSONB NOT NULL,
    "published_revision" INTEGER,
    "published_config" JSONB,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "invitation_designs_pkey" PRIMARY KEY ("event_id"),
    CONSTRAINT "invitation_designs_event_id_fkey"
        FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "invitation_designs_revision_check" CHECK (
        "revision" > 0 AND (
            ("published_revision" IS NULL AND "published_config" IS NULL)
            OR ("published_revision" BETWEEN 1 AND "revision" AND "published_revision" IS NOT NULL AND "published_config" IS NOT NULL)
        )
    )
);
