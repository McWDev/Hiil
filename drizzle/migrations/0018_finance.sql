CREATE TABLE "charge_waivers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"charge_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"reason" varchar(500) NOT NULL,
	"status" varchar(20) DEFAULT 'PENDING' NOT NULL,
	"requested_by" uuid,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" varchar(500),
	CONSTRAINT "charge_waivers_amount_check" CHECK ("charge_waivers"."amount" > 0),
	CONSTRAINT "charge_waivers_status_check" CHECK ("charge_waivers"."status" IN ('PENDING','APPROVED','REJECTED','CANCELLED'))
);
--> statement-breakpoint
CREATE TABLE "fee_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"fee_category_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"due_date" date,
	CONSTRAINT "fee_plan_items_amount_check" CHECK ("fee_plan_items"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "fee_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_id" uuid NOT NULL,
	"term_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receipt_counters" (
	"branch_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"last" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "receipt_counters_branch_id_year_pk" PRIMARY KEY("branch_id","year")
);
--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "idempotency_key" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "note" varchar(300);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reversed_by" uuid;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reversed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "reversal_reason" varchar(300);--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "description" varchar(200);--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "term_id" uuid;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "fee_plan_item_id" uuid;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "discount" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "discount_reason" varchar(300);--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "waived" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "created_by" uuid;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "cancelled_by" uuid;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "student_charges" ADD COLUMN "cancel_reason" varchar(300);--> statement-breakpoint
ALTER TABLE "charge_waivers" ADD CONSTRAINT "charge_waivers_charge_id_student_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."student_charges"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge_waivers" ADD CONSTRAINT "charge_waivers_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge_waivers" ADD CONSTRAINT "charge_waivers_requested_by_app_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charge_waivers" ADD CONSTRAINT "charge_waivers_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan_items" ADD CONSTRAINT "fee_plan_items_plan_id_fee_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."fee_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plan_items" ADD CONSTRAINT "fee_plan_items_fee_category_id_fee_categories_id_fk" FOREIGN KEY ("fee_category_id") REFERENCES "public"."fee_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plans" ADD CONSTRAINT "fee_plans_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plans" ADD CONSTRAINT "fee_plans_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fee_plans" ADD CONSTRAINT "fee_plans_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_counters" ADD CONSTRAINT "receipt_counters_branch_id_branches_id_fk" FOREIGN KEY ("branch_id") REFERENCES "public"."branches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_charge_waivers_branch_status" ON "charge_waivers" USING btree ("branch_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_charge_waivers_pending" ON "charge_waivers" USING btree ("charge_id") WHERE "charge_waivers"."status" = 'PENDING';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_fee_plan_items_plan_category" ON "fee_plan_items" USING btree ("plan_id","fee_category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_fee_plans_branch_term_name" ON "fee_plans" USING btree ("branch_id","term_id","name");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reversed_by_app_users_id_fk" FOREIGN KEY ("reversed_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_charges" ADD CONSTRAINT "student_charges_term_id_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."terms"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_charges" ADD CONSTRAINT "student_charges_fee_plan_item_id_fee_plan_items_id_fk" FOREIGN KEY ("fee_plan_item_id") REFERENCES "public"."fee_plan_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_charges" ADD CONSTRAINT "student_charges_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_charges" ADD CONSTRAINT "student_charges_cancelled_by_app_users_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."app_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_payments_student" ON "payments" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "idx_charges_student" ON "student_charges" USING btree ("student_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_charges_student_plan_item" ON "student_charges" USING btree ("student_id","fee_plan_item_id");--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_idempotency_key_unique" UNIQUE("idempotency_key");--> statement-breakpoint
ALTER TABLE "student_charges" ADD CONSTRAINT "student_charges_reductions_check" CHECK ("student_charges"."discount" >= 0 AND "student_charges"."waived" >= 0 AND "student_charges"."discount" + "student_charges"."waived" <= "student_charges"."amount");