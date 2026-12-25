-- Programs are replaced by teaching courses: keep any programs as courses, then remove them.
INSERT INTO "courses" ("code", "name", "is_active")
SELECT "code", "name", "is_active" FROM "programs"
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "class_sections" DROP CONSTRAINT IF EXISTS "class_sections_program_id_programs_id_fk";
--> statement-breakpoint
ALTER TABLE "class_sections" DROP COLUMN "program_id";
--> statement-breakpoint
DROP TABLE "programs";
