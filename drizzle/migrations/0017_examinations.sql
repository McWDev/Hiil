CREATE TABLE "exam_marks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"paper_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"marks" numeric(6, 2),
	"absent" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exam_marks_value_check" CHECK (("exam_marks"."absent" AND "exam_marks"."marks" IS NULL) OR (NOT "exam_marks"."absent" AND "exam_marks"."marks" IS NOT NULL AND "exam_marks"."marks" >= 0))
);
--> statement-breakpoint
CREATE TABLE "exam_papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"class_section_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"max_marks" numeric(6, 2) NOT NULL,
	"sits_on" date,
	"status" varchar(20) DEFAULT 'DRAFT' NOT NULL,
	"submitted_by" uuid,
	"submitted_at" timestamp with time zone,
	CONSTRAINT "exam_papers_status_check" CHECK ("exam_papers"."status" IN ('DRAFT','SUBMITTED')),
	CONSTRAINT "exam_papers_max_check" CHECK ("exam_papers"."max_marks" > 0 AND "exam_papers"."max_marks" <= 1000)
);
--> statement-breakpoint
CREATE TABLE "exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid NOT NULL,
	"term_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"weight" integer,
	"starts_on" date,
	"ends_on" date,
	"status" varchar(20) DEFAULT 'SETUP' NOT NULL,
	"grade_scale" jsonb,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone,
	CONSTRAINT "exams_status_check" CHECK ("exams"."status" IN ('SETUP','MARKING','PUBLISHED')),
	CONSTRAINT "exams_weight_check" CHECK ("exams"."weight" IS NULL OR ("exams"."weight" >= 1 AND "exams"."weight" <= 100)),
	CONSTRAINT "exams_dates_check" CHECK ("exams"."starts_on" IS NULL OR "exams"."ends_on" IS NULL OR "exams"."ends_on" >= "exams"."starts_on")
);
--> statement-breakpoint
CREATE TABLE "grade_bands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grade" varchar(5) NOT NULL,
	"min_percent" numeric(5, 2) NOT NULL,
	"remark" varchar(60),
	"is_pass" boolean DEFAULT true NOT NULL,
	CONSTRAINT "grade_bands_grade_unique" UNIQUE("grade"),
	CONSTRAINT "grade_bands_min_percent_unique" UNIQUE("min_percent"),
	CONSTRAINT "grade_bands_min_check" CHECK ("grade_bands"."min_percent" >= 0 AND "grade_bands"."min_percent" <= 100)
);
--> statement-breakpoint
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_paper_id_exam_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."exam_papers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_marks" ADD CONSTRAINT "exam_marks_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_class_section_id_class_sections_id_fk" FOREIGN KEY ("class_section_id") REFERENCES "public"."class_sections"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_papers" ADD CONSTRAINT "exam_papers_submitted_by_app_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_published_by_app_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_exam_marks_paper_student" ON "exam_marks" USING btree ("paper_id","student_id");--> statement-breakpoint
CREATE INDEX "idx_exam_marks_student" ON "exam_marks" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_exam_papers_exam_class_course" ON "exam_papers" USING btree ("exam_id","class_section_id","course_id");--> statement-breakpoint
CREATE INDEX "idx_exam_papers_class" ON "exam_papers" USING btree ("class_section_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_exams_branch_term_name" ON "exams" USING btree ("branch_id","term_id","name");--> statement-breakpoint
CREATE INDEX "idx_exams_term" ON "exams" USING btree ("term_id");--> statement-breakpoint
-- A starting grading scale; Main Center can change it under Examinations → Grading scale.
INSERT INTO "grade_bands" ("grade", "min_percent", "remark", "is_pass") VALUES
  ('A', 90, 'Excellent', true),
  ('B', 80, 'Very good', true),
  ('C', 70, 'Good', true),
  ('D', 60, 'Satisfactory', true),
  ('E', 50, 'Pass', true),
  ('F', 0, 'Fail', false)
ON CONFLICT DO NOTHING;
