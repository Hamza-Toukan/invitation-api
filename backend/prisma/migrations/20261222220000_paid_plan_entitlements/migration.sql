BEGIN;

CREATE TYPE "PlanCapability" AS ENUM ('PHOTO_GALLERY','MESSAGING','TABLE_SEATING','RECEPTION','REPORT_EXPORTS');
ALTER TABLE "pricing_plans" ADD COLUMN "capabilities" "PlanCapability"[] NOT NULL DEFAULT ARRAY[]::"PlanCapability"[];
UPDATE "pricing_plans"
SET "capabilities" = ARRAY['PHOTO_GALLERY','MESSAGING','TABLE_SEATING','RECEPTION','REPORT_EXPORTS']::"PlanCapability"[]
WHERE "slug" = 'premium-vip';

ALTER TABLE "orders"
    ADD COLUMN "pricing_plan_id" UUID,
    ADD COLUMN "plan_max_guests" INTEGER,
    ADD COLUMN "plan_capabilities" "PlanCapability"[] NOT NULL DEFAULT ARRAY[]::"PlanCapability"[],
    ADD CONSTRAINT "orders_pricing_plan_id_fkey"
        FOREIGN KEY ("pricing_plan_id") REFERENCES "pricing_plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "orders_plan_snapshot_check" CHECK (
        ("pricing_plan_id" IS NULL AND "plan_max_guests" IS NULL AND cardinality("plan_capabilities") = 0)
        OR ("pricing_plan_id" IS NOT NULL AND "plan_max_guests" IS NOT NULL AND "plan_max_guests" >= 0)
    );

ALTER TABLE "events" ADD COLUMN "legacy_plan_access" BOOLEAN NOT NULL DEFAULT false;
UPDATE "events" SET "legacy_plan_access" = true WHERE "status" IN ('PUBLISHED','EXPIRED');

COMMIT;
