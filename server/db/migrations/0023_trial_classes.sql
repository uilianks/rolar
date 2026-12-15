CREATE TYPE "public"."trial_status" AS ENUM('pending', 'confirmed', 'came', 'missed', 'joined');--> statement-breakpoint
CREATE TABLE "trial_requests" (
	"id" text PRIMARY KEY NOT NULL,
	"academy_id" text NOT NULL,
	"class_id" text NOT NULL,
	"date" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"note" text,
	"status" "trial_status" DEFAULT 'pending' NOT NULL,
	"student_id" text,
	"sender_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "academies" ADD COLUMN "trials_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "academy_classes" ADD COLUMN "trial" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "trial_requests" ADD CONSTRAINT "trial_requests_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_requests" ADD CONSTRAINT "trial_requests_class_id_academy_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."academy_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_requests" ADD CONSTRAINT "trial_requests_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trial_requests_academy_idx" ON "trial_requests" USING btree ("academy_id","date");--> statement-breakpoint
CREATE INDEX "trial_requests_sender_idx" ON "trial_requests" USING btree ("sender_hash","created_at");