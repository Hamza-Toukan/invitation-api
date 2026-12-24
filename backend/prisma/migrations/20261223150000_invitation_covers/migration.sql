ALTER TABLE "events"
    ADD COLUMN "cover_draft_url" TEXT,
    ADD COLUMN "cover_published_url" TEXT,
    ADD COLUMN "cover_revision" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "cover_published_revision" INTEGER,
    ADD CONSTRAINT "events_cover_revision_check" CHECK (
        (("cover_revision" = 0 AND "cover_draft_url" IS NULL)
            OR ("cover_revision" > 0 AND "cover_draft_url" IS NOT NULL))
        AND (("cover_published_revision" IS NULL AND "cover_published_url" IS NULL)
            OR ("cover_published_revision" IS NOT NULL AND "cover_published_revision" BETWEEN 1 AND "cover_revision"
                AND "cover_published_url" IS NOT NULL))
    );
