CREATE TABLE "event_tables" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    CONSTRAINT "event_tables_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "event_tables_capacity_positive" CHECK ("capacity" > 0)
);
CREATE UNIQUE INDEX "event_tables_event_id_name_key" ON "event_tables"("event_id", "name");
ALTER TABLE "event_tables" ADD CONSTRAINT "event_tables_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "guests" ADD COLUMN "table_id" UUID;
CREATE INDEX "guests_table_id_idx" ON "guests"("table_id");
ALTER TABLE "guests" ADD CONSTRAINT "guests_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "event_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;
