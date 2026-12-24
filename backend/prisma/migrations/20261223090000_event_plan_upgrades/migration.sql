BEGIN;

ALTER TABLE "orders"
    ADD COLUMN "upgrade_from_order_id" UUID,
    ADD COLUMN "upgrade_target_price" DECIMAL(10,2),
    ADD CONSTRAINT "orders_upgrade_from_order_id_fkey"
        FOREIGN KEY ("upgrade_from_order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
    ADD CONSTRAINT "orders_upgrade_details_check" CHECK (
        ("upgrade_from_order_id" IS NULL AND "upgrade_target_price" IS NULL)
        OR ("upgrade_from_order_id" IS NOT NULL AND "upgrade_from_order_id" <> "id"
            AND "upgrade_target_price" IS NOT NULL AND "upgrade_target_price" >= 0
            AND "pricing_plan_id" IS NOT NULL AND "amount" BETWEEN 0 AND "upgrade_target_price")
    );

CREATE INDEX "orders_upgrade_from_order_id_idx" ON "orders"("upgrade_from_order_id");
CREATE UNIQUE INDEX "orders_one_completed_upgrade_per_source_idx"
    ON "orders"("upgrade_from_order_id") WHERE "status" = 'COMPLETED' AND "upgrade_from_order_id" IS NOT NULL;

COMMIT;
