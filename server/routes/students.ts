import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";

import { graduationInput, studentInput } from "../../src/shared/domain";
import * as s from "../db/schema";
import { type AppEnv, body, fail } from "../http";
import { requireOwner, requireStaff } from "./academies";

/** The academy's students: records kept by its staff. A student has no account and never opens the app. */
export const studentsRoutes = new Hono<AppEnv>();

// The plan is left out: fees are the owner's business (see billing).
const columns = {
  id: s.students.id,
  name: s.students.name,
  belt: s.students.belt,
  stripes: s.students.stripes,
  birthDate: s.students.birthDate,
  phone: s.students.phone,
  active: s.students.active,
  createdAt: s.students.createdAt,
};

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** A student of this academy, whether still training there or not. */
export async function findStudent(c: Context<AppEnv>, academyId: string, studentId: string) {
  const [st] = await c
    .get("db")
    .select(columns)
    .from(s.students)
    .where(and(eq(s.students.id, studentId), eq(s.students.academyId, academyId)));
  if (!st) fail(404, "studentNotFound");
  return st;
}

/** Everyone on record, with how often each was marked present in the last 30 days. */
studentsRoutes.get("/academies/:id/students", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const rows = await c
    .get("db")
    .select({
      ...columns,
      attendance30d: sql<number>`(select count(*)::int from student_attendance x where x.student_id = ${s.students.id} and x.date >= ${daysAgo(30)})`,
    })
    .from(s.students)
    .where(eq(s.students.academyId, a.id))
    .orderBy(asc(s.students.name));
  return c.json(rows);
});

studentsRoutes.post("/academies/:id/students", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const input = await body(c, studentInput);
  const [st] = await c.get("db").insert(s.students).values({ ...input, academyId: a.id }).returning(columns);
  return c.json(st, 201);
});

/** The record with its graduation history, latest first. */
studentsRoutes.get("/academies/:id/students/:studentId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  const promotions = await c
    .get("db")
    .select({ id: s.studentPromotions.id, belt: s.studentPromotions.belt, stripes: s.studentPromotions.stripes, promotedOn: s.studentPromotions.promotedOn })
    .from(s.studentPromotions)
    .where(eq(s.studentPromotions.studentId, st.id))
    .orderBy(desc(s.studentPromotions.promotedOn), desc(s.studentPromotions.createdAt));
  return c.json({ ...st, promotions });
});

studentsRoutes.put("/academies/:id/students/:studentId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  const input = await body(c, studentInput);
  const [updated] = await c
    .get("db")
    .update(s.students)
    // The day they left is kept for the owner's growth numbers; coming back clears it.
    .set({ ...input, birthDate: input.birthDate ?? null, phone: input.phone ?? null, leftOn: input.active ? null : st.active ? new Date().toISOString().slice(0, 10) : undefined })
    .where(eq(s.students.id, st.id))
    .returning(columns);
  return c.json(updated);
});

/**
 * Erases the record with its roll calls, payments, graduations and events. Owner only: it takes money
 * records with it. A student who simply left is marked inactive instead, which keeps the history.
 */
studentsRoutes.delete("/academies/:id/students/:studentId", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  await c.get("db").delete(s.students).where(eq(s.students.id, st.id));
  return c.body(null, 204);
});

/** Records a graduation. The record shows the latest one by date, so older ones can be added afterwards. */
studentsRoutes.post("/academies/:id/students/:studentId/promotions", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  const input = await body(c, graduationInput);
  const p = await c.get("db").transaction(async (tx) => {
    const [created] = await tx.insert(s.studentPromotions).values({ ...input, studentId: st.id }).returning({ id: s.studentPromotions.id });
    const [latest] = await tx
      .select({ belt: s.studentPromotions.belt, stripes: s.studentPromotions.stripes })
      .from(s.studentPromotions)
      .where(eq(s.studentPromotions.studentId, st.id))
      .orderBy(desc(s.studentPromotions.promotedOn), desc(s.studentPromotions.createdAt))
      .limit(1);
    await tx.update(s.students).set(latest).where(eq(s.students.id, st.id));
    return created;
  });
  return c.json(p, 201);
});

/**
 * Removes a graduation recorded by mistake. If the record still shows that graduation's belt, it goes back to
 * the latest one left; a belt someone set by hand on the record is not touched.
 */
studentsRoutes.delete("/academies/:id/students/:studentId/promotions/:promotionId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  await c.get("db").transaction(async (tx) => {
    const [gone] = await tx
      .delete(s.studentPromotions)
      .where(and(eq(s.studentPromotions.id, c.req.param("promotionId")), eq(s.studentPromotions.studentId, st.id)))
      .returning({ belt: s.studentPromotions.belt, stripes: s.studentPromotions.stripes });
    if (!gone || gone.belt !== st.belt || gone.stripes !== st.stripes) return;
    const [latest] = await tx
      .select({ belt: s.studentPromotions.belt, stripes: s.studentPromotions.stripes })
      .from(s.studentPromotions)
      .where(eq(s.studentPromotions.studentId, st.id))
      .orderBy(desc(s.studentPromotions.promotedOn), desc(s.studentPromotions.createdAt))
      .limit(1);
    if (latest) await tx.update(s.students).set(latest).where(eq(s.students.id, st.id));
  });
  return c.body(null, 204);
});

/** Who came to class most this month (by the roll calls). */
studentsRoutes.get("/academies/:id/ranking", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;
  const rows = await c
    .get("db")
    .select({ id: s.students.id, name: s.students.name, belt: s.students.belt, stripes: s.students.stripes, classes: sql<number>`count(*)::int` })
    .from(s.studentAttendance)
    .innerJoin(s.students, eq(s.students.id, s.studentAttendance.studentId))
    .where(and(eq(s.students.academyId, a.id), eq(s.students.active, true), gte(s.studentAttendance.date, monthStart)))
    .groupBy(s.students.id)
    .orderBy(desc(sql`count(*)`), asc(s.students.name))
    .limit(10);
  return c.json(rows);
});

/**
 * Active students not marked present for `days` or more (or never), longest absence first. Someone on
 * record for less than `days` is not "missing" yet.
 */
studentsRoutes.get("/academies/:id/inactive", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const days = z.coerce.number().int().min(7).max(180).catch(14).parse(c.req.query("days"));
  const rows = await c
    .get("db")
    .select({
      id: s.students.id,
      name: s.students.name,
      belt: s.students.belt,
      stripes: s.students.stripes,
      phone: s.students.phone,
      lastSeen: sql<string | null>`(select max(x.date) from student_attendance x where x.student_id = ${s.students.id})`,
    })
    .from(s.students)
    .where(and(eq(s.students.academyId, a.id), eq(s.students.active, true), sql`${s.students.createdAt} < ${new Date(Date.now() - days * 86_400_000)}`));
  const since = daysAgo(days);
  const missing = rows.filter((r) => !r.lastSeen || r.lastSeen < since).sort((x, y) => (x.lastSeen ?? "").localeCompare(y.lastSeen ?? ""));
  return c.json({ days, students: missing });
});
