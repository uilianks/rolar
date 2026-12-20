ALTER TABLE "academies" ADD COLUMN "graduation_rules" jsonb;--> statement-breakpoint
ALTER TABLE "academies" ADD COLUMN "kiosk_fee_notice" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "kiosk_code_misses" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "frozen_from" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "frozen_until" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "payer_id" text;--> statement-breakpoint
ALTER TABLE "students" ADD COLUMN "check_in_code" text;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_payer_id_students_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."students"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Every student already on record gets a check-in code. The row's number within its academy goes through a
-- permutation of 0000-9999 (7919 shares no factor with 10000), so codes are unique there and not in a row.
UPDATE "students" s SET "check_in_code" = lpad((((n.rn * 7919) + 1234) % 10000)::text, 4, '0')
FROM (SELECT "id", row_number() OVER (PARTITION BY "academy_id" ORDER BY "created_at", "id") AS rn FROM "students") n
WHERE n."id" = s."id";--> statement-breakpoint
CREATE UNIQUE INDEX "students_academy_code_idx" ON "students" USING btree ("academy_id","check_in_code");