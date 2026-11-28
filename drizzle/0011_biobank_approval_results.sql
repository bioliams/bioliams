CREATE TABLE "analytes" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"name" text NOT NULL,
	"code" text,
	"unit" text,
	"category" text,
	"ref_low" numeric,
	"ref_high" numeric,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "test_results" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"entity_id" text NOT NULL,
	"analyte_id" text NOT NULL,
	"value" text NOT NULL,
	"unit" text,
	"measured_at" timestamp,
	"note" text,
	"entered_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notifications" ALTER COLUMN "entity_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "biobank_requests" ADD COLUMN "requester_name" text;--> statement-breakpoint
ALTER TABLE "biobank_requests" ADD COLUMN "approved_by" text;--> statement-breakpoint
ALTER TABLE "biobank_requests" ADD COLUMN "approved_at" timestamp;--> statement-breakpoint
ALTER TABLE "biobank_requests" ADD COLUMN "approval_note" text;--> statement-breakpoint
ALTER TABLE "entities" ADD COLUMN "checked_out_quantity" numeric;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "request_id" text;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "recipient_id" text;--> statement-breakpoint
ALTER TABLE "analytes" ADD CONSTRAINT "analytes_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_analyte_id_analytes_id_fk" FOREIGN KEY ("analyte_id") REFERENCES "public"."analytes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_entered_by_user_id_fk" FOREIGN KEY ("entered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analytes_org_idx" ON "analytes" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "analytes_org_name_idx" ON "analytes" USING btree ("organization_id","name");--> statement-breakpoint
CREATE INDEX "test_results_entity_idx" ON "test_results" USING btree ("entity_id");--> statement-breakpoint
CREATE UNIQUE INDEX "test_results_entity_analyte_idx" ON "test_results" USING btree ("entity_id","analyte_id");--> statement-breakpoint
ALTER TABLE "biobank_requests" ADD CONSTRAINT "biobank_requests_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_request_id_biobank_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."biobank_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_id_user_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_recipient_idx" ON "notifications" USING btree ("recipient_id");