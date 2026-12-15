CREATE TABLE "event_students" (
	"event_id" text NOT NULL,
	"student_id" text NOT NULL,
	"category" text,
	"result" "competition_result",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_students_event_id_student_id_pk" PRIMARY KEY("event_id","student_id")
);
--> statement-breakpoint
CREATE TABLE "student_attendance" (
	"class_id" text NOT NULL,
	"date" text NOT NULL,
	"student_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "student_attendance_class_id_date_student_id_pk" PRIMARY KEY("class_id","date","student_id")
);
--> statement-breakpoint
CREATE TABLE "student_payments" (
	"id" text PRIMARY KEY NOT NULL,
	"academy_id" text NOT NULL,
	"student_id" text NOT NULL,
	"plan_id" text,
	"amount_cents" integer NOT NULL,
	"method" "payment_method" NOT NULL,
	"paid_on" text NOT NULL,
	"covers_from" text NOT NULL,
	"months" integer DEFAULT 1 NOT NULL,
	"note" text,
	"recorded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_promotions" (
	"id" text PRIMARY KEY NOT NULL,
	"student_id" text NOT NULL,
	"belt" "belt" NOT NULL,
	"stripes" integer DEFAULT 0 NOT NULL,
	"promoted_on" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" text PRIMARY KEY NOT NULL,
	"academy_id" text NOT NULL,
	"name" text NOT NULL,
	"belt" "belt" DEFAULT 'white' NOT NULL,
	"stripes" integer DEFAULT 0 NOT NULL,
	"birth_date" text,
	"phone" text,
	"plan_id" text,
	"active" boolean DEFAULT true NOT NULL,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_students" ADD CONSTRAINT "event_students_event_id_academy_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."academy_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_students" ADD CONSTRAINT "event_students_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_attendance" ADD CONSTRAINT "student_attendance_class_id_academy_classes_id_fk" FOREIGN KEY ("class_id") REFERENCES "public"."academy_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_attendance" ADD CONSTRAINT "student_attendance_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_payments" ADD CONSTRAINT "student_payments_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_payments" ADD CONSTRAINT "student_payments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_payments" ADD CONSTRAINT "student_payments_plan_id_membership_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."membership_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_payments" ADD CONSTRAINT "student_payments_recorded_by_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_promotions" ADD CONSTRAINT "student_promotions_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_academy_id_academies_id_fk" FOREIGN KEY ("academy_id") REFERENCES "public"."academies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_plan_id_membership_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."membership_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_students_student_idx" ON "event_students" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "student_attendance_student_idx" ON "student_attendance" USING btree ("student_id","date");--> statement-breakpoint
CREATE INDEX "student_payments_academy_student_idx" ON "student_payments" USING btree ("academy_id","student_id","covers_from");--> statement-breakpoint
CREATE INDEX "student_promotions_student_idx" ON "student_promotions" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "students_academy_idx" ON "students" USING btree ("academy_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "students_academy_user_idx" ON "students" USING btree ("academy_id","user_id");--> statement-breakpoint
-- conversion: until now every student was an account. Each account that is an active member of an
-- academy, or left it with payments, roll calls or events on record, becomes a student record there
-- (inactive when no longer a member). The account's e-mail and birth year are not copied: the academy
-- never saw them. The old tables are left as they are. tests/students-conversion.test.ts runs this block.
INSERT INTO "students" ("id", "academy_id", "user_id", "name", "belt", "stripes", "plan_id", "active", "created_at")
SELECT gen_random_uuid()::text, x.academy_id, x.user_id, coalesce(p.name, u.name), coalesce(p.belt, 'white'), coalesce(p.stripes, 0),
       m.plan_id, coalesce(m.status = 'active', false), coalesce(m.created_at, now())
FROM (
  SELECT academy_id, user_id FROM academy_members WHERE status = 'active'
  UNION SELECT academy_id, user_id FROM payments
  UNION SELECT k.academy_id, a.user_id FROM attendance a JOIN academy_classes k ON k.id = a.class_id
  UNION SELECT e.academy_id, ea.user_id FROM event_attendees ea JOIN academy_events e ON e.id = ea.event_id
) x
JOIN "user" u ON u.id = x.user_id
LEFT JOIN profiles p ON p.user_id = x.user_id
LEFT JOIN academy_members m ON m.academy_id = x.academy_id AND m.user_id = x.user_id;
--> statement-breakpoint
INSERT INTO "student_attendance" ("class_id", "date", "student_id", "created_at")
SELECT a.class_id, a.date, s.id, a.created_at
FROM attendance a
JOIN academy_classes k ON k.id = a.class_id
JOIN students s ON s.academy_id = k.academy_id AND s.user_id = a.user_id;
--> statement-breakpoint
INSERT INTO "student_payments" ("id", "academy_id", "student_id", "plan_id", "amount_cents", "method", "paid_on", "covers_from", "months", "note", "recorded_by", "created_at")
SELECT p.id, p.academy_id, s.id, p.plan_id, p.amount_cents, p.method, p.paid_on, p.covers_from, p.months, p.note, p.recorded_by, p.created_at
FROM payments p
JOIN students s ON s.academy_id = p.academy_id AND s.user_id = p.user_id;
--> statement-breakpoint
INSERT INTO "event_students" ("event_id", "student_id", "category", "result", "created_at")
SELECT ea.event_id, s.id, ea.category, ea.result, ea.created_at
FROM event_attendees ea
JOIN academy_events e ON e.id = ea.event_id
JOIN students s ON s.academy_id = e.academy_id AND s.user_id = ea.user_id;
--> statement-breakpoint
INSERT INTO "student_promotions" ("id", "student_id", "belt", "stripes", "promoted_on", "created_at")
SELECT gen_random_uuid()::text, s.id, pr.belt, pr.stripes, pr.promoted_on, pr.created_at
FROM promotions pr
JOIN students s ON s.user_id = pr.user_id;
