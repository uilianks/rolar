// Access rules. Every route that reads or writes user content goes through these functions,
// so the rules live in one place (docs/03-dados.md) and the tests cover each one.
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { isMinor } from "../src/shared/domain";
import type { Db } from "./db/client";
import { academyMembers, students } from "./db/schema";

/** True when an admin suspended the account: its content is hidden from everyone else. */
export function suspended(userId: AnyPgColumn | string): SQL {
  return sql`exists (select 1 from "user" u where u.id = ${userId} and u.suspended_at is not null)`;
}

/**
 * The person's place on an academy's staff: owner or coach, asked for (pending) or active. A student has no
 * place on it (see `ownRecords`). Rows with the old "student" role belong to accounts from before students
 * were records, and give no access.
 */
export async function membership(db: Db, academyId: string, userId: string) {
  const [m] = await db
    .select()
    .from(academyMembers)
    .where(and(eq(academyMembers.academyId, academyId), eq(academyMembers.userId, userId), inArray(academyMembers.role, ["owner", "coach"])));
  return m ?? null;
}

/**
 * The records a person reads as a student: the ones on the roll that carry the e-mail they sign in with
 * (`email`: AppEnv's, already proven by the login and in lower case). The staff write that e-mail on the
 * record, so it is they who open the record to the student, or to a parent whose e-mail is on a child's.
 * Nothing is stored: taking the e-mail off the record, or marking the student as gone, closes it again.
 */
export function ownRecords(email: string | null): SQL {
  return email ? and(eq(students.active, true), sql`lower(${students.email}) = ${email}`)! : sql`false`;
}

/**
 * What a device handed to the students may still ask for (`path` without the /api prefix): the roll call
 * they take on it, and nothing else until staff give the PIN. Whoever holds the tablet must not reach the
 * fees, the students' records or the account that is signed in.
 */
export function kioskAllows(path: string) {
  return path === "/kiosk" || path.startsWith("/kiosk/");
}

/** Minors keep initials: a photo would make them identifiable to strangers (photos are served without login). */
export function canHaveAvatar(birthYear: number) {
  return !isMinor(birthYear);
}

export function isActiveStaff(m: { role: string; status: string } | null) {
  return !!m && m.status === "active" && (m.role === "owner" || m.role === "coach");
}

/** The owner alone sees the fees (plans, payments, who is late), decides who coaches and deletes a student's record. */
export function isActiveOwner(m: { role: string; status: string } | null) {
  return !!m && m.status === "active" && m.role === "owner";
}
