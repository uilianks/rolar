CREATE TABLE "student_measurements" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"measured_on" text NOT NULL,
	"weight_kg" double precision,
	"height_cm" double precision,
	"muscle_kg" double precision,
	"fat_pct" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "health_consent_on" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "health_notes" text;--> statement-breakpoint
ALTER TABLE "student_measurements" ADD CONSTRAINT "student_measurements_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "student_measurements_student_idx" ON "student_measurements" USING btree ("student_id","measured_on");