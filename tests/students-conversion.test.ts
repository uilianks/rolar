// The data migration that turned student accounts into student records (0017), and the one that makes
// those records anew when the new app goes live (0020), because the old app went on being used after
// 0017. Here the same statements run over rows written the old way.
import { readFileSync } from "node:fs";

import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";

import * as s from "../server/db/schema";
import { testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;
beforeAll(async () => {
  api = await testApi();
});
afterAll(() => api.close());

const run = async (file: string, from = "") => {
  const migration = readFileSync(new URL(`../server/db/migrations/${file}`, import.meta.url), "utf8");
  for (const statement of migration.slice(migration.indexOf(from)).split("--> statement-breakpoint")) await api.db.execute(sql.raw(statement));
};

it("turns the accounts of an academy into student records, with their history, and again at go-live", async () => {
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

  await run("0017_students.sql", "-- conversion");

  const records = async () => (await db.select().from(s.students).where(eq(s.students.academyId, a.id))).sort((x, y) => x.name.localeCompare(y.name));
  const names = async () => (await records()).map((x) => `${x.name} ${x.active ? "active" : "left"}`);
  expect(await names()).toEqual(["Ana active", "dono active", "saiu left"]);
  const first = (await records()).find((x) => x.userId === pupil.id)!;
  expect(first).toMatchObject({ belt: "blue", stripes: 2, planId: plan.id, birthDate: null, phone: null });
  expect(await db.select().from(s.studentAttendance).where(eq(s.studentAttendance.studentId, first.id))).toMatchObject([{ classId: klass.id, date: "2026-01-05" }]);

  // The old app goes on being used: someone joins and trains, Ana trains and pays once more, then leaves.
  const late = await api.user("chegou", { name: "Bia" });
  await db.insert(s.academyMembers).values({ academyId: a.id, userId: late.id, role: "student", status: "active" });
  await db.insert(s.attendance).values([{ classId: klass.id, date: "2026-02-02", userId: late.id }, { classId: klass.id, date: "2026-02-02", userId: pupil.id }]);
  await db.insert(s.payments).values({ ...paid, userId: pupil.id, paidOn: "2026-02-04", coversFrom: "2026-02" });
  await db.delete(s.academyMembers).where(and(eq(s.academyMembers.academyId, a.id), eq(s.academyMembers.userId, pupil.id)));
  // Meanwhile a record was made by hand in the new app, with a roll call of its own.
  const [byHand] = await db.insert(s.students).values({ academyId: a.id, name: "Rui", phone: "+351 912 345 678" }).returning();
  await db.insert(s.studentAttendance).values({ classId: klass.id, date: "2026-02-02", studentId: byHand.id });

  // Going live makes the records anew from the accounts as they are now; twice gives the same.
  for (let round = 1; round <= 2; round++) {
    await run("0020_reconvert.sql");
    expect(await names()).toEqual(["Ana left", "Bia active", "dono active", "Rui active", "saiu left"]);
  }
  const students = await records();
  expect(students.find((x) => x.id === byHand.id)).toMatchObject({ phone: "+351 912 345 678", leftOn: null });
  expect(await db.select().from(s.studentAttendance).where(eq(s.studentAttendance.studentId, byHand.id))).toHaveLength(1);
  const bia = students.find((x) => x.userId === late.id)!;
  expect(await db.select().from(s.studentAttendance).where(eq(s.studentAttendance.studentId, bia.id))).toMatchObject([{ date: "2026-02-02" }]);
  const ana = students.find((x) => x.userId === pupil.id)!;
  // Who left is dated by the last roll call they were at.
  expect(ana.leftOn).toBe("2026-02-02");
  expect(await db.select().from(s.studentAttendance).where(eq(s.studentAttendance.studentId, ana.id))).toHaveLength(2);
  expect(await db.select().from(s.studentPayments).where(eq(s.studentPayments.studentId, ana.id))).toHaveLength(2);
  expect(ana).toMatchObject({ belt: "blue", stripes: 2, planId: null });
  expect(await db.select().from(s.eventStudents).where(eq(s.eventStudents.studentId, ana.id))).toMatchObject([{ eventId: event.id, category: "Adulto · Azul", result: "gold" }]);
  expect(await db.select().from(s.studentPromotions).where(eq(s.studentPromotions.studentId, ana.id))).toMatchObject([{ belt: "blue", promotedOn: "2025-06-01" }]);
  expect((await db.select().from(s.studentPayments).where(eq(s.studentPayments.academyId, a.id))).map((p) => p.coversFrom).sort()).toEqual(["2025-11", "2026-01", "2026-02"]);

  // The person's right to erasure still reaches the record made from their account.
  expect((await api.call("DELETE", "/me", { cookie: pupil.cookie })).status).toBe(204);
  expect(await db.select().from(s.students).where(eq(s.students.id, ana.id))).toEqual([]);
  expect(await db.select().from(s.studentPayments).where(eq(s.studentPayments.studentId, ana.id))).toEqual([]);
});

it("removes the accounts of the old app by hand, after go-live, and keeps their records", async () => {
  // The file as it is run: step 1 (the list of who stays, and what it means) and step 2 (the removal).
  const [listing, removal] = readFileSync(new URL("../scripts/remove-old-accounts.sql", import.meta.url), "utf8")
    .split(/(?=-- 2\. REMOVAL)/)
    .map((part) => part.split("--> statement-breakpoint").filter((x) => x.replace(/--.*$/gm, "").trim()));
  const db = api.db;
  const owner = await api.user("mestre");
  const a = await api.approvedAcademy(owner.cookie);
  const coach = await api.user("prof");
  const pupil = await api.user("aluno_antigo", { name: "Caio" });
  const trains = await api.user("tambem_treina", { name: "Dudu" }); // on no staff, kept by e-mail: an admin who is also a student
  const asked = await api.user("quer_ser_prof"); // asked to coach and was never accepted
  const [klass] = await db.insert(s.academyClasses).values({ academyId: a.id, weekday: 2, startTime: "18:00", durationMin: 60, title: "Gi", kind: "gi" }).returning();
  await db.insert(s.academyMembers).values([
    { academyId: a.id, userId: coach.id, role: "coach", status: "active" },
    { academyId: a.id, userId: pupil.id, role: "student", status: "active" },
    { academyId: a.id, userId: trains.id, role: "student", status: "active" },
    { academyId: a.id, userId: asked.id, role: "coach", status: "pending" },
  ]);
  await db.insert(s.attendance).values({ classId: klass.id, date: "2026-03-03", userId: pupil.id });
  await run("0020_reconvert.sql");
  const record = async (name: string) => (await db.select().from(s.students).where(and(eq(s.students.academyId, a.id), eq(s.students.name, name))))[0];
  expect((await record("Caio")).userId).toBe(pupil.id);
  const accounts = async () => (await db.select({ id: s.user.id }).from(s.user)).map((u) => u.id);

  // Step 1 only makes the list and shows it: the staff, whoever is named by e-mail, and how much goes.
  const shown = [];
  for (const step of listing) shown.push((await db.execute(sql.raw(step.replace("IN ('')", "IN ('tambem_treina@example.com')")))).rows);
  const [staying, [counts]] = shown.slice(-2);
  const stays = staying.map((r) => `${String(r.email)} ${String(r.stays_as)}`);
  expect(stays).toEqual(expect.arrayContaining(["mestre@example.com owner", "prof@example.com coach", "tambem_treina@example.com by e-mail"]));
  expect(stays.join()).not.toMatch(/quer_ser_prof|aluno_antigo|admin/);
  const before = await accounts();
  expect(before).toEqual(expect.arrayContaining([pupil.id, asked.id]));

  // Step 2: the accounts go, the records stay with their history.
  for (const step of removal) await db.execute(sql.raw(step));
  const left = await accounts();
  expect(before.length - left.length).toBe(Number(counts.accounts_to_remove));
  expect(left).toEqual(expect.arrayContaining([owner.id, coach.id, trains.id]));
  expect(left).not.toContain(pupil.id);
  expect(left).not.toContain(asked.id);
  const caio = await record("Caio");
  expect(caio).toMatchObject({ userId: null, active: true });
  expect(await db.select().from(s.studentAttendance).where(eq(s.studentAttendance.studentId, caio.id))).toMatchObject([{ date: "2026-03-03" }]);
  expect((await api.call("GET", "/me", { cookie: pupil.cookie })).status).toBe(401);
  expect((await api.call("GET", `/academies/${a.id}/students`, { cookie: coach.cookie })).status).toBe(200);
  // Whoever was kept by e-mail is still signed in, and their record still belongs to their account.
  expect((await api.call("GET", "/me", { cookie: trains.cookie })).status).toBe(200);
  expect((await record("Dudu")).userId).toBe(trains.id);

  // An admin on no staff, and not named, went too; signing in again makes an account that is an admin by its e-mail.
  expect((await api.call("GET", "/admin/academies", { cookie: await api.signIn("admin@example.com") })).status).toBe(200);

  // Where no academy has an owner the roles are not what the removal expects, and it removes nothing.
  const other = await testApi();
  await other.user("alguem");
  for (const step of [...listing, ...removal]) await other.db.execute(sql.raw(step));
  expect(await other.db.select().from(s.user)).toHaveLength(1);
  await other.close();
});
