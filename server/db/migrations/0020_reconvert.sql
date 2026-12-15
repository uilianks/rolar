-- The conversion of 0017, once more. A preview build applied 0017 to the production database while the
-- old app was still the one in use, so whatever was recorded there afterwards (new members, roll calls,
-- payments, someone leaving) is missing from the records. This runs with the first production deploy of
-- the new app: the records made from accounts are made anew from the old tables as they stand then.
-- Records made by hand (no account) and their history are kept. On a database where 0017 has just run,
-- this makes the same records again. tests/students-conversion.test.ts runs this file.
DELETE FROM "students" WHERE "user_id" IS NOT NULL;
--> statement-breakpoint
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
--> statement-breakpoint
-- As in 0019: who had already left, on the day of their last roll call or the day the record was made.
UPDATE "students" SET "left_on" = coalesce((SELECT max(x."date") FROM "student_attendance" x WHERE x."student_id" = "students"."id"), to_char("students"."created_at", 'YYYY-MM-DD')) WHERE NOT "active" AND "left_on" IS NULL;
