ALTER TABLE "student_enrollments" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "student_enrollments" ADD COLUMN "ended_by" uuid;--> statement-breakpoint
ALTER TABLE "student_enrollments" ADD COLUMN "end_reason" text;--> statement-breakpoint
ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_ended_by_app_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_enrollments_class_status" ON "student_enrollments" USING btree ("class_section_id","status");--> statement-breakpoint
CREATE INDEX "idx_enrollments_student" ON "student_enrollments" USING btree ("student_id","starts_on");