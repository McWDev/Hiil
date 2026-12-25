-- Keep existing names: join the parts into the new full name before the old columns go.
UPDATE "students" SET "full_name" = trim(regexp_replace(concat_ws(' ', "first_name", "middle_name", "last_name"), '\s+', ' ', 'g')) WHERE "full_name" IS NULL;--> statement-breakpoint
DROP INDEX "students_name_idx";--> statement-breakpoint
ALTER TABLE "students" ALTER COLUMN "full_name" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "students_full_name_idx" ON "students" USING btree (lower("full_name"));--> statement-breakpoint
ALTER TABLE "students" DROP COLUMN "first_name";--> statement-breakpoint
ALTER TABLE "students" DROP COLUMN "middle_name";--> statement-breakpoint
ALTER TABLE "students" DROP COLUMN "last_name";