CREATE TABLE "student_photos" (
	"student_id" uuid PRIMARY KEY NOT NULL,
	"content_type" varchar(40) NOT NULL,
	"data" "bytea" NOT NULL,
	"size_bytes" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_photos_type_check" CHECK ("student_photos"."content_type" IN ('image/jpeg','image/png','image/webp')),
	CONSTRAINT "student_photos_size_check" CHECK ("student_photos"."size_bytes" > 0 AND "student_photos"."size_bytes" <= 2097152)
);
--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "full_name" varchar(200);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "place_of_birth" varchar(120);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "blood_type" varchar(8);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "education_level" varchar(30);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "orphan_status" varchar(30);--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "previous_school" varchar(200);--> statement-breakpoint
ALTER TABLE "student_photos" ADD CONSTRAINT "student_photos_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;