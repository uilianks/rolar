-- One-off, run by hand: removes the accounts of the old app that have no use in the new one.
--
-- Who stays: every active owner or coach of an academy, and whoever is added to the list by e-mail in
-- step 1 (an admin who also trains, say). Every other account goes, with what only an account has (old
-- training diary, follows, notifications, profile photo). The student records made from those accounts
-- STAY, with their roll calls, payments and graduations: only their link to a login goes. The record of
-- an account that stays keeps its link.
--
-- When: only after the new app is live in production. Its first deploy makes the records anew from the old
-- accounts (migration 0020); an account removed before that takes its student with it.
-- Where: the SQL editor of Neon, on the production database. Run step 1 and read what it shows; then step 2.
-- It cannot be undone: create a restore point in Neon right before step 2.
-- If no academy has an active owner, step 2 removes nothing (the roles are not what this expects).

-- 1. THE LIST of accounts that stay, and what it means. Touches nothing but the list; can be run again.
DROP TABLE IF EXISTS accounts_to_keep;
--> statement-breakpoint
CREATE TABLE accounts_to_keep AS
SELECT DISTINCT user_id AS id FROM academy_members WHERE role IN ('owner', 'coach') AND status = 'active';
--> statement-breakpoint
-- Anyone else who must stay: their e-mails between the quotes, in lower case, as in IN ('a@x.com', 'b@y.com').
-- Typed when this is run and never saved in this file, which is public.
INSERT INTO accounts_to_keep
SELECT id FROM "user" WHERE lower(email) IN ('') AND id NOT IN (SELECT id FROM accounts_to_keep);
--> statement-breakpoint
SELECT u.name, u.email, coalesce(string_agg(DISTINCT m.role::text, ', '), 'by e-mail') AS stays_as
FROM accounts_to_keep k
JOIN "user" u ON u.id = k.id
LEFT JOIN academy_members m ON m.user_id = u.id AND m.role IN ('owner', 'coach') AND m.status = 'active'
GROUP BY u.id, u.name, u.email
ORDER BY stays_as, u.name;
--> statement-breakpoint
SELECT
  (SELECT count(*) FROM "user" WHERE id NOT IN (SELECT id FROM accounts_to_keep)) AS accounts_to_remove,
  (SELECT count(*) FROM students WHERE user_id NOT IN (SELECT id FROM accounts_to_keep)) AS records_kept_without_login;
--> statement-breakpoint

-- 2. REMOVAL: all or nothing. The records let go of the accounts first, or they would go with them.
BEGIN;
--> statement-breakpoint
UPDATE students SET user_id = NULL
WHERE user_id NOT IN (SELECT id FROM accounts_to_keep)
  AND EXISTS (SELECT 1 FROM academy_members WHERE role = 'owner' AND status = 'active');
--> statement-breakpoint
DELETE FROM "user"
WHERE id NOT IN (SELECT id FROM accounts_to_keep)
  AND EXISTS (SELECT 1 FROM academy_members WHERE role = 'owner' AND status = 'active');
--> statement-breakpoint
DROP TABLE accounts_to_keep;
--> statement-breakpoint
COMMIT;
