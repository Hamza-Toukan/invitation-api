ALTER TABLE "events"
    ADD COLUMN "music_draft_url" TEXT,
    ADD COLUMN "music_draft_track_id" UUID,
    ADD COLUMN "music_revision" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "music_published_revision" INTEGER,
    ADD CONSTRAINT "events_music_revision_check" CHECK (
        ("music_revision" > 0 OR ("music_revision" = 0 AND "music_draft_url" IS NULL))
        AND ("music_draft_track_id" IS NULL OR "music_draft_url" IS NOT NULL)
        AND ("music_published_revision" IS NULL OR "music_published_revision" BETWEEN 1 AND "music_revision")
    );
