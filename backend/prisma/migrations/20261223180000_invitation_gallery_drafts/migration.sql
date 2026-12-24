BEGIN;

ALTER TABLE "events"
    ADD COLUMN "gallery_revision" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "gallery_published_revision" INTEGER,
    ADD COLUMN "gallery_published" JSONB,
    ADD CONSTRAINT "events_gallery_revision_check" CHECK (
        "gallery_revision" >= 0 AND (
            ("gallery_published_revision" IS NULL AND "gallery_published" IS NULL)
            OR ("gallery_published_revision" IS NOT NULL
                AND "gallery_published_revision" BETWEEN 0 AND "gallery_revision"
                AND "gallery_published" IS NOT NULL
                AND jsonb_typeof("gallery_published") = 'array')
        )
    );

UPDATE "events" AS e
SET "gallery_published_revision" = 0,
    "gallery_published" = COALESCE((
        SELECT jsonb_agg(jsonb_build_object('id', g."id", 'imageUrl', g."image_url", 'order', g."display_order")
                        ORDER BY g."display_order", g."id")
        FROM "event_galleries" AS g
        WHERE g."event_id" = e."id"
    ), '[]'::jsonb)
WHERE e."status" <> 'DRAFT';

COMMIT;
