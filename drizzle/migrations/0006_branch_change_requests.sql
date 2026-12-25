CREATE TABLE "branch_change_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"changes" jsonb NOT NULL,
	"reason" text NOT NULL,
	"requested_by" uuid,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	CONSTRAINT "branch_change_requests_status_check" CHECK ("branch_change_requests"."status" IN ('PENDING','APPROVED','REJECTED','CANCELLED'))
);
--> statement-breakpoint
ALTER TABLE "branch_change_requests" ADD CONSTRAINT "branch_change_requests_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_change_requests" ADD CONSTRAINT "branch_change_requests_requested_by_app_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "branch_change_requests" ADD CONSTRAINT "branch_change_requests_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_one_pending_change_per_branch" ON "branch_change_requests" USING btree ("branch_id") WHERE "branch_change_requests"."status" = 'PENDING';--> statement-breakpoint
CREATE INDEX "branch_change_requests_branch_idx" ON "branch_change_requests" USING btree ("branch_id","requested_at");