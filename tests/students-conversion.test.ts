// The data migration that turned student accounts into student records (0017). It ran once, on a
// database where students were accounts; here the same statements run over rows written the old way.
import { readFileSync } from "node:fs";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";

import * as s from "../server/db/schema";
import { testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;
beforeAll(async () => {
  api = await testApi();
});
afterAll(() => api.close());

it("turns the accounts of an academy into student records, with their history", async () => {
  const owner = await api.user("dono");
  const a = await api.approvedAcademy(owner.cookie);
  const pupil = await api.user("aluna", { name: "Ana", belt: "blue", stripes: 2 });
  const gone = await api.user("saiu"); // left the academy, but paid once
  const asked = await api.user("pediu"); // asked to join and was never accepted
  const db = api.db;
  const [plan] = await db.insert(s.membershipPlans).values({ academyId: a.id, name: "Mensal", priceCents: 4500 }).returning();
  const [klass] = await db.insert(s.academyClasses).values({ academyId: a.id, weekday: 1, startTime: "19:00", durationMin: 90, title: "Gi", kind: "gi" }).returning();
  const [event] = await db
    .insert(s.academyEvents)
    .values({ academyId: a.id, kind: "competition", title: "Open", startsAt: new Date("2026-01-10T09:00:00Z"), createdBy: owner.id })
    .returning();
  await db.insert(s.academyMembers).values([
    { academyId: a.id, userId: pupil.id, role: "student", status: "active", planId: plan.id },
    { academyId: a.id, userId: asked.id, role: "student", status: "pending" },
  ]);
  const paid = { academyId: a.id, planId: plan.id, amountCents: 4500, method: "cash" as const, paidOn: "2026-01-05", coversFrom: "2026-01", months: 1 };
  await db.insert(s.payments).values([{ ...paid, userId: pupil.id }, { ...paid, userId: gone.id, paidOn: "2025-11-03", coversFrom: "2025-11" }]);
  await db.insert(s.attendance).values({ classId: klass.id, date: "2026-01-05", userId: pupil.id });
  await db.insert(s.eventAttendees).values({ eventId: event.id, userId: pupil.id, category: "Adulto · Azul", result: "gold" });
  await db.insert(s.promotions).values({ userId: pupil.id, belt: "blue", stripes: 0, promotedOn: "2025-06-01" });

  const migration = readFileSync(new URL("../server/db/migrations/0017_students.sql", import.meta.url), "utf8");
  for (const statement of migration.slice(migration.indexOf("-- conversion")).split("--> statement-breakpoint")) await db.execute(sql.raw(statement));

  const students = await db.select().from(s.students).where(eq(s.students.academyId, a.id));
  expect(students.map((x) => `${x.name} ${x.active ? "active" : "left"}`).sort()).toEqual(["Ana active", "dono active", "saiu left"]);
  const ana = students.find((x) => x.userId === pupil.id)!;
  expect(ana).toMatchObject({ belt: "blue", stripes: 2, planId: plan.id, birthDate: null, phone: null });
  expect(await db.select().from(s.studentAttendance).where(eq(s.studentAttendance.studentId, ana.id))).toMatchObject([{ classId: klass.id, date: "2026-01-05" }]);
  expect(await db.select().from(s.eventStudents).where(eq(s.eventStudents.studentId, ana.id))).toMatchObject([{ eventId: event.id, category: "Adulto · Azul", result: "gold" }]);
  expect(await db.select().from(s.studentPromotions).where(eq(s.studentPromotions.studentId, ana.id))).toMatchObject([{ belt: "blue", promotedOn: "2025-06-01" }]);
  expect((await db.select().from(s.studentPayments).where(eq(s.studentPayments.academyId, a.id))).map((p) => p.coversFrom).sort()).toEqual(["2025-11", "2026-01"]);

  // The person's right to erasure still reaches the record made from their account.
  expect((await api.call("DELETE", "/me", { cookie: pupil.cookie })).status).toBe(204);
  expect(await db.select().from(s.students).where(eq(s.students.id, ana.id))).toEqual([]);
  expect(await db.select().from(s.studentPayments).where(eq(s.studentPayments.studentId, ana.id))).toEqual([]);
});
