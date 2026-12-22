ALTER TABLE "branches" DROP CONSTRAINT "branches_status_check";--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "requested_start_date" date;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "submitted_by" uuid;--> statement-breakpoint
ALTER TABLE "branches" ADD COLUMN "activated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_submitted_by_app_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_status_check" CHECK ("branches"."status" IN ('PENDING_APPROVAL','APPROVED','ACTIVE','REJECTED','SUSPENDED','ARCHIVED'));