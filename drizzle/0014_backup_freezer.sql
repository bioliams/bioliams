ALTER TABLE "locations" ADD COLUMN "mirror_of_id" text;--> statement-breakpoint
CREATE INDEX "locations_mirror_idx" ON "locations" USING btree ("mirror_of_id");