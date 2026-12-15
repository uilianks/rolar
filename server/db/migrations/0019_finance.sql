CREATE TYPE "public"."expense_category" AS ENUM('rent', 'payroll', 'utilities', 'equipment', 'marketing', 'taxes', 'other');--> statement-breakpoint
CREATE TABLE "academy_expenses" (
	"id" text PRIMARY KEY NOT NULL,
	"academy_id" text NOT NULL,
	"description" text NOT NULL,
	"category" "expense_category" NOT NULL,
	"amount_cents" integer NOT NULL,
	"spent_on" text NOT NULL,
	"monthly" boolean DEFAULT false NOT NULL,
	"ends_on" text,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "left_on" text;--> statement-breakpoint
ALTER TABLE "academy_expenses" ADD CONSTRAINT "academy_expenses_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "academy_expenses" ADD CONSTRAINT "academy_expenses_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "academy_expenses_academy_idx" ON "academy_expenses" USING btree ("academy_id","spent_on");--> statement-breakpoint
-- Students who had already left: the day of their last roll call, or the day the record was made.
UPDATE "students" SET "left_on" = coalesce((SELECT max(x."date") FROM "student_attendance" x WHERE x."student_id" = "students"."id"), to_char("students"."created_at", 'YYYY-MM-DD')) WHERE NOT "active";
