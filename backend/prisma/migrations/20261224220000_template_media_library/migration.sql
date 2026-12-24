CREATE TYPE "TemplateMediaKind" AS ENUM ('TEMPLATE_IMAGE', 'COVER_IMAGE', 'MUSIC');

CREATE TABLE "template_media_assets" (
    "id" UUID NOT NULL,
    "kind" "TemplateMediaKind" NOT NULL,
    "label" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL CHECK ("size_bytes" > 0),
    "storage_key" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "template_media_assets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "template_media_assets_storage_key_key" ON "template_media_assets"("storage_key");
CREATE INDEX "template_media_assets_created_at_id_idx" ON "template_media_assets"("created_at", "id");
CREATE INDEX "template_media_assets_kind_created_at_id_idx" ON "template_media_assets"("kind", "created_at", "id");

ALTER TABLE "templates"
  ADD COLUMN "preview_asset_id" UUID,
  ADD COLUMN "cover_asset_id" UUID,
  ADD COLUMN "music_asset_id" UUID,
  ADD CONSTRAINT "templates_preview_asset_id_fkey" FOREIGN KEY ("preview_asset_id") REFERENCES "template_media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "templates_cover_asset_id_fkey" FOREIGN KEY ("cover_asset_id") REFERENCES "template_media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "templates_music_asset_id_fkey" FOREIGN KEY ("music_asset_id") REFERENCES "template_media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "templates_preview_asset_id_idx" ON "templates"("preview_asset_id");
CREATE INDEX "templates_cover_asset_id_idx" ON "templates"("cover_asset_id");
CREATE INDEX "templates_music_asset_id_idx" ON "templates"("music_asset_id");
