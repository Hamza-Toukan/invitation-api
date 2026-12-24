-- Only one checkout may wait for payment per event. Resolve any existing
-- duplicate PENDING orders before applying this migration.
CREATE UNIQUE INDEX "orders_one_pending_per_event_idx"
ON "orders"("event_id") WHERE "status" = 'PENDING';
