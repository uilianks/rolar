import { randomInt } from "node:crypto";

import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";

import { type Belt, frozenIn, graduationInput, graduationRules, graduationRulesInput, measurementInput, studentInput, type StudentInput } from "../../src/shared/domain";
import type { Db } from "../db/client";
import * as s from "../db/schema";
import { type AppEnv, body, fail, isUniqueViolation } from "../http";
import { requireOwner, requireStaff } from "./academies";

/** The academy's students: records kept by its staff. A student who signs in reads their own record (routes/me.ts), never these routes. */
export const studentsRoutes = new Hono<AppEnv>();

// The plan is left out: fees are the owner's business (see billing).
const columns = {
  id: s.students.id,
  name: s.students.name,
  belt: s.students.belt,
  stripes: s.students.stripes,
  birthDate: s.students.birthDate,
  phone: s.students.phone,
  email: s.students.email,
  emergencyName: s.students.emergencyName,
  emergencyPhone: s.students.emergencyPhone,
  joinedOn: s.students.joinedOn,
  notes: s.students.notes,
  active: s.students.active,
  // Whether the membership is on hold is the staff's to know (the student is not "missing"); what is paid is not.
  frozenFrom: s.students.frozenFrom,
  frozenUntil: s.students.frozenUntil,
  checkInCode: s.students.checkInCode,
  createdAt: s.students.createdAt,
};

/** One record, opened: health data rides along, which the list of everyone never carries. */
const record = { ...columns, leftOn: s.students.leftOn, healthConsentOn: s.students.healthConsentOn, healthNotes: s.students.healthNotes };
const measurementColumns = {
  id: s.studentMeasurements.id,
  measuredOn: s.studentMeasurements.measuredOn,
  weightKg: s.studentMeasurements.weightKg,
  heightCm: s.studentMeasurements.heightCm,
  muscleKg: s.studentMeasurements.muscleKg,
  fatPct: s.studentMeasurements.fatPct,
};
const today = () => new Date().toISOString().slice(0, 10);

/**
 * What a form's input is saved as. Health data is kept only while the student's consent is on the record:
 * the day it was given stays, and without it the health notes are dropped.
 */
const saved = ({ healthConsent, healthNotes, ...input }: StudentInput, since: string | null = null) => ({
  ...input,
  healthConsentOn: healthConsent ? (since ?? today()) : null,
  healthNotes: healthConsent ? (healthNotes ?? null) : null,
});

/** What the form may leave empty: saved as nothing, so emptying a field on the record clears it. */
const emptied = (i: StudentInput) => ({
  birthDate: i.birthDate ?? null,
  phone: i.phone ?? null,
  email: i.email ?? null,
  emergencyName: i.emergencyName ?? null,
  emergencyPhone: i.emergencyPhone ?? null,
  joinedOn: i.joinedOn ?? null,
  notes: i.notes ?? null,
});

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

// The student is named in full ("students"."id") in these two: in a query on one table Drizzle writes a
// column as a bare "id", which inside a subquery on a table that has an id of its own means that one.
/** The day of the graduation the record's rank comes from: the latest on record, "" when none was recorded here. */
const promotedOn = sql<string>`coalesce((select p.promoted_on from student_promotions p where p.student_id = "students"."id" order by p.promoted_on desc, p.created_at desc limit 1), '')`;
/** Classes since that graduation: what the rules of graduation count. Every class, for a student never graduated here. */
const rankClasses = sql<number>`(select count(*)::int from student_attendance x where x.student_id = "students"."id" and x.date > ${promotedOn})`;

/** Classes each belt asks for before the next step: what the staff set, the defaults elsewhere. */
async function rulesOf(db: Db, academyId: string) {
  const [{ rules }] = await db.select({ rules: s.academies.graduationRules }).from(s.academies).where(eq(s.academies.id, academyId));
  return graduationRules(rules);
}

/** A student of this academy, whether still training there or not. */
export async function findStudent(c: Context<AppEnv>, academyId: string, studentId: string) {
  const [st] = await c
    .get("db")
    .select(record)
    .from(s.students)
    .where(and(eq(s.students.id, studentId), eq(s.students.academyId, academyId)));
  if (!st) fail(404, "studentNotFound");
  return st;
}

/**
 * Everyone on record, with how often each was marked present in the last 30 days, when they last came and
 * how far they are from the next stripe or belt (`rankNeeded` 0: their belt has no rule).
 */
studentsRoutes.get("/academies/:id/students", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const db = c.get("db");
  const rows = await db
    .select({
      ...columns,
      attendance30d: sql<number>`(select count(*)::int from student_attendance x where x.student_id = ${s.students.id} and x.date >= ${daysAgo(30)})`,
      lastSeen: sql<string | null>`(select max(x.date) from student_attendance x where x.student_id = ${s.students.id})`,
      rankClasses,
    })
    .from(s.students)
    .where(eq(s.students.academyId, a.id))
    .orderBy(asc(s.students.name));
  const rules = await rulesOf(db, a.id);
  return c.json(rows.map((r) => ({ ...r, rankNeeded: rules[r.belt] })));
});

/** The classes each belt asks for before the next stripe or belt. */
studentsRoutes.get("/academies/:id/graduation", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  return c.json({ rules: await rulesOf(c.get("db"), a.id) });
});

/** The staff set them, like the timetable: it is the coaches who graduate. */
studentsRoutes.put("/academies/:id/graduation", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const { rules } = await body(c, graduationRulesInput);
  await c.get("db").update(s.academies).set({ graduationRules: rules }).where(eq(s.academies.id, a.id));
  return c.json({ rules });
});

studentsRoutes.post("/academies/:id/students", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const input = await body(c, studentInput);
  const trialId = c.req.query("trial");
  // The check-in code is four digits picked at random; when someone in the academy already has them
  // (the index says so), another four are tried.
  for (let attempt = 1; ; attempt++) {
    try {
      const st = await c.get("db").transaction(async (tx) => {
        const [st] = await tx
          .insert(s.students)
          .values({ ...saved(input), academyId: a.id, checkInCode: String(randomInt(10_000)).padStart(4, "0") })
          .returning(record);
        // The visitor of a trial class joined: the request points to the record made from it, once.
        if (trialId) {
          const linked = await tx
            .update(s.trialRequests)
            .set({ status: "joined", studentId: st.id })
            .where(and(eq(s.trialRequests.id, trialId), eq(s.trialRequests.academyId, a.id), isNull(s.trialRequests.studentId)))
            .returning({ id: s.trialRequests.id });
          if (!linked.length) fail(404, "trialNotFound");
        }
        return st;
      });
      return c.json(st, 201);
    } catch (e) {
      if (!isUniqueViolation(e) || attempt >= 20) throw e;
    }
  }
});

/** The day a student started: the one on the record, or the day the record was made. */
export const joinedDay = (st: { joinedOn: string | null; createdAt: Date }) => st.joinedOn ?? st.createdAt.toISOString().slice(0, 10);

const ATTENDANCE_WEEKS = 8;

/**
 * How often the student comes: every presence counted, and the last eight weeks class by class. A
 * student picks their classes, so a class is missed only when it is one they came to in those weeks, the
 * roll was called on that date and they were not on it. Dates before they joined, after they left or
 * cancelled are not theirs to miss.
 */
async function attendanceOf(db: Db, st: { id: string; joinedOn: string | null; createdAt: Date; leftOn: string | null }) {
  const from = daysAgo(ATTENDANCE_WEEKS * 7 - 1);
  const ofStudent = eq(s.studentAttendance.studentId, st.id);
  const [{ total, last }] = await db.select({ total: sql<number>`count(*)::int`, last: sql<string | null>`max(${s.studentAttendance.date})` }).from(s.studentAttendance).where(ofStudent);
  const came = await db.select({ classId: s.studentAttendance.classId, date: s.studentAttendance.date }).from(s.studentAttendance).where(and(ofStudent, gte(s.studentAttendance.date, from)));
  const classIds = [...new Set(came.map((x) => x.classId))];
  if (!classIds.length) return { weeks: ATTENDANCE_WEEKS, total, last, sessions: [] };

  const classes = await db.select({ id: s.academyClasses.id, title: s.academyClasses.title, startTime: s.academyClasses.startTime }).from(s.academyClasses).where(inArray(s.academyClasses.id, classIds));
  // A roll was called where someone is marked present or the sheet was saved (the same rule as the pending roll calls).
  const marked = await db.selectDistinct({ classId: s.studentAttendance.classId, date: s.studentAttendance.date }).from(s.studentAttendance).where(and(inArray(s.studentAttendance.classId, classIds), gte(s.studentAttendance.date, from)));
  const saved = await db.select({ classId: s.classOccurrences.classId, date: s.classOccurrences.date, cancelled: s.classOccurrences.cancelled }).from(s.classOccurrences).where(and(inArray(s.classOccurrences.classId, classIds), gte(s.classOccurrences.date, from)));

  const key = (x: { classId: string; date: string }) => `${x.classId}/${x.date}`;
  const present = new Set(came.map(key));
  const cancelled = new Set(saved.filter((x) => x.cancelled).map(key));
  const theirs = (date: string) => date >= joinedDay(st) && (!st.leftOn || date <= st.leftOn);
  const sessions = [...new Map([...marked, ...saved].map((x) => [key(x), x])).values()]
    .filter((x) => present.has(key(x)) || (!cancelled.has(key(x)) && theirs(x.date)))
    .map((x) => {
      const k = classes.find((k) => k.id === x.classId)!;
      return { classId: x.classId, date: x.date, title: k.title, startTime: k.startTime, present: present.has(key(x)) };
    })
    .sort((x, y) => y.date.localeCompare(x.date) || y.startTime.localeCompare(x.startTime));
  return { weeks: ATTENDANCE_WEEKS, total, last, sessions };
}

/**
 * What the academy knows about a student beyond the record itself: the graduations and body measurements,
 * how often they come, how far they are from the next stripe or belt (`rank`: classes since the last
 * graduation, against what the belt asks for), and the events they were listed in with the result of each,
 * latest first.
 */
export async function historyOf(db: Db, academyId: string, st: { id: string; belt: Belt; joinedOn: string | null; createdAt: Date; leftOn: string | null }) {
  const promotions = await db
    .select({ id: s.studentPromotions.id, belt: s.studentPromotions.belt, stripes: s.studentPromotions.stripes, promotedOn: s.studentPromotions.promotedOn })
    .from(s.studentPromotions)
    .where(eq(s.studentPromotions.studentId, st.id))
    .orderBy(desc(s.studentPromotions.promotedOn), desc(s.studentPromotions.createdAt));
  const measurements = await db
    .select(measurementColumns)
    .from(s.studentMeasurements)
    .where(eq(s.studentMeasurements.studentId, st.id))
    .orderBy(desc(s.studentMeasurements.measuredOn), desc(s.studentMeasurements.createdAt));
  const events = await db
    .select({ id: s.academyEvents.id, title: s.academyEvents.title, kind: s.academyEvents.kind, startsAt: s.academyEvents.startsAt, category: s.eventStudents.category, result: s.eventStudents.result })
    .from(s.eventStudents)
    .innerJoin(s.academyEvents, eq(s.academyEvents.id, s.eventStudents.eventId))
    .where(eq(s.eventStudents.studentId, st.id))
    .orderBy(desc(s.academyEvents.startsAt));
  const [progress] = await db.select({ classes: rankClasses, since: promotedOn }).from(s.students).where(eq(s.students.id, st.id));
  const rank = { classes: progress.classes, needed: (await rulesOf(db, academyId))[st.belt], since: progress.since || null };
  return { promotions, measurements, attendance: await attendanceOf(db, st), events, rank };
}

/** The record, opened, with its history (`historyOf`). Fees are not here: they are the owner's (billing). */
studentsRoutes.get("/academies/:id/students/:studentId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  return c.json({ ...st, ...(await historyOf(c.get("db"), a.id, st)) });
});

studentsRoutes.put("/academies/:id/students/:studentId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  const input = await body(c, studentInput);
  const updated = await c.get("db").transaction(async (tx) => {
    // Consent taken back: the measurements kept under it go with the health notes.
    if (!input.healthConsent) await tx.delete(s.studentMeasurements).where(eq(s.studentMeasurements.studentId, st.id));
    // Whoever left is off the fees: the students they paid for go back to paying for themselves, for the owner to pick someone else.
    if (!input.active) await tx.update(s.students).set({ payerId: null }).where(eq(s.students.payerId, st.id));
    const [row] = await tx
      .update(s.students)
      // The day they left is kept for the owner's growth numbers; coming back clears it.
      .set({ ...saved(input, st.healthConsentOn), ...emptied(input), leftOn: input.active ? null : st.active ? today() : undefined })
      .where(eq(s.students.id, st.id))
      .returning(record);
    return row;
  });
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

/** Records what was measured on a day. Only for a student whose consent to health data is on the record. */
studentsRoutes.post("/academies/:id/students/:studentId/measurements", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  const input = await body(c, measurementInput);
  if (!st.healthConsentOn) fail(409, "healthConsent");
  const [m] = await c.get("db").insert(s.studentMeasurements).values({ ...input, studentId: st.id }).returning(measurementColumns);
  return c.json(m, 201);
});

studentsRoutes.delete("/academies/:id/students/:studentId/measurements/:measurementId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  await c.get("db").delete(s.studentMeasurements).where(and(eq(s.studentMeasurements.id, c.req.param("measurementId")), eq(s.studentMeasurements.studentId, st.id)));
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
 * record for less than `days` is not "missing" yet, and neither is one whose membership is on hold.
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
      frozenFrom: s.students.frozenFrom,
      frozenUntil: s.students.frozenUntil,
    })
    .from(s.students)
    .where(and(eq(s.students.academyId, a.id), eq(s.students.active, true), sql`${s.students.createdAt} < ${new Date(Date.now() - days * 86_400_000)}`));
  const since = daysAgo(days);
  const missing = rows
    .filter((r) => (!r.lastSeen || r.lastSeen < since) && !frozenIn(r, today().slice(0, 7)))
    .sort((x, y) => (x.lastSeen ?? "").localeCompare(y.lastSeen ?? ""));
  return c.json({ days, students: missing });
});
