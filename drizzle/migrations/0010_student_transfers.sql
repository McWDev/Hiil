CREATE TABLE "student_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"from_branch_id" uuid NOT NULL,
	"to_branch_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"requested_by" uuid,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision_by" uuid,
	"decision_at" timestamp with time zone,
	"decision_reason" text,
	"completed_at" timestamp with time zone,
	"from_enrollment_id" uuid,
	"to_enrollment_id" uuid,
	CONSTRAINT "student_transfers_status_check" CHECK ("student_transfers"."status" IN ('PENDING','APPROVED','REJECTED','CANCELLED','COMPLETED')),
	CONSTRAINT "student_transfers_branches_check" CHECK ("student_transfers"."from_branch_id" <> "student_transfers"."to_branch_id")
);
--> statement-breakpoint
ALTER TABLE "student_transfers" ADD CONSTRAINT "student_transfers_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_transfers" ADD CONSTRAINT "student_transfers_from_branch_id_branches_id_fk" FOREIGN KEY ("from_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_transfers" ADD CONSTRAINT "student_transfers_to_branch_id_branches_id_fk" FOREIGN KEY ("to_branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_transfers" ADD CONSTRAINT "student_transfers_requested_by_app_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_transfers" ADD CONSTRAINT "student_transfers_decision_by_app_users_id_fk" FOREIGN KEY ("decision_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_transfers" ADD CONSTRAINT "student_transfers_from_enrollment_id_student_enrollments_id_fk" FOREIGN KEY ("from_enrollment_id") REFERENCES "public"."student_enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_transfers" ADD CONSTRAINT "student_transfers_to_enrollment_id_student_enrollments_id_fk" FOREIGN KEY ("to_enrollment_id") REFERENCES "public"."student_enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_one_open_transfer_per_student" ON "student_transfers" USING btree ("student_id") WHERE "student_transfers"."status" IN ('PENDING','APPROVED');--> statement-breakpoint
CREATE INDEX "idx_transfers_status_date" ON "student_transfers" USING btree ("status","requested_at");--> statement-breakpoint
CREATE INDEX "idx_transfers_student" ON "student_transfers" USING btree ("student_id","requested_at");