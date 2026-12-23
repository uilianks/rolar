import { and, asc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";

import { attendanceInput, classInput, occurrenceInput } from "../../src/shared/domain";
import * as s from "../db/schema";
import { type AppEnv, body, fail, viewer } from "../http";
import { requireReader, requireStaff } from "./academies";

/** The weekly timetable and the roll calls taken from it. */
export const classesRoutes = new Hono<AppEnv>();

export const classColumns = {
  id: s.academyClasses.id,
  academyId: s.academyClasses.academyId,
  weekday: s.academyClasses.weekday,
  startTime: s.academyClasses.startTime,
  durationMin: s.academyClasses.durationMin,
  title: s.academyClasses.title,
  kind: s.academyClasses.kind,
  trial: s.academyClasses.trial,
};

/** ISO weekday (1 = Monday) of a YYYY-MM-DD date. */
export function isoWeekday(date: string) {
  return ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

const DAY = 86_400_000;

/** A roll call is for a day of that class, not ahead of it and not older than 60 days. */
export function checkRollCallDate(k: { weekday: number }, date: string) {
  if (isoWeekday(date) !== k.weekday) fail(400, "notClassDay");
  const max = new Date(Date.now() + DAY).toISOString().slice(0, 10); // timezones ahead of UTC
  const min = new Date(Date.now() - 60 * DAY).toISOString().slice(0, 10);
  if (date > max) fail(400, "futureRollCall");
  if (date < min) fail(400, "rollCallTooOld");
}

function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function timeZone(c: Parameters<typeof viewer>[0]) {
  const tz = c.req.query("tz") ?? "UTC";
  if (!isValidTimeZone(tz)) fail(400, "invalidTimeZone");
  return tz;
}

/** Local date (YYYY-MM-DD) and minutes since midnight of an instant in `tz`. */
export function localParts(at: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

export const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

async function staffAcademy(c: Parameters<typeof viewer>[0], academyId: string) {
  return (await requireStaff(c, academyId)).a;
}

/** A live class of this academy. */
export async function findClass(c: Parameters<typeof viewer>[0], academyId: string, classId: string) {
  const [k] = await c
    .get("db")
    .select(classColumns)
    .from(s.academyClasses)
    .where(and(eq(s.academyClasses.id, classId), eq(s.academyClasses.academyId, academyId), isNull(s.academyClasses.archivedAt)));
  if (!k) fail(404, "classNotFound");
  return k;
}

/** The week's classes. The students read them too. */
classesRoutes.get("/academies/:id/classes", async (c) => {
  const a = await requireReader(c, c.req.param("id"));
  const rows = await c
    .get("db")
    .select(classColumns)
    .from(s.academyClasses)
    .where(and(eq(s.academyClasses.academyId, a.id), isNull(s.academyClasses.archivedAt)))
    .orderBy(asc(s.academyClasses.weekday), asc(s.academyClasses.startTime));
  return c.json(rows);
});

classesRoutes.post("/academies/:id/classes", async (c) => {
  const a = await staffAcademy(c, c.req.param("id"));
  const input = await body(c, classInput);
  const [k] = await c.get("db").insert(s.academyClasses).values({ ...input, academyId: a.id }).returning(classColumns);
  return c.json(k, 201);
});

classesRoutes.put("/academies/:id/classes/:classId", async (c) => {
  const a = await staffAcademy(c, c.req.param("id"));
  const k = await findClass(c, a.id, c.req.param("classId"));
  const input = await body(c, classInput);
  const [updated] = await c.get("db").update(s.academyClasses).set(input).where(eq(s.academyClasses.id, k.id)).returning(classColumns);
  return c.json(updated);
});

/** Archived, not deleted: past roll calls stay attached to the class. */
classesRoutes.delete("/academies/:id/classes/:classId", async (c) => {
  const a = await staffAcademy(c, c.req.param("id"));
  const k = await findClass(c, a.id, c.req.param("classId"));
  await c.get("db").update(s.academyClasses).set({ archivedAt: new Date() }).where(eq(s.academyClasses.id, k.id));
  return c.body(null, 204);
});

async function occurrence(c: Parameters<typeof viewer>[0], classId: string, date: string) {
  const [o] = await c
    .get("db")
    .select({ cancelled: s.classOccurrences.cancelled, note: s.classOccurrences.note, topic: s.classOccurrences.topic })
    .from(s.classOccurrences)
    .where(and(eq(s.classOccurrences.classId, classId), eq(s.classOccurrences.date, date)));
  return o ?? { cancelled: false, note: null, topic: null };
}

/** Staff cancel one date of a class (holiday) or leave a note on it. */
classesRoutes.put("/academies/:id/classes/:classId/occurrences/:date", async (c) => {
  const staffId = viewer(c);
  const a = await staffAcademy(c, c.req.param("id"));
  const k = await findClass(c, a.id, c.req.param("classId"));
  const date = attendanceInput.shape.date.parse(c.req.param("date"));
  if (isoWeekday(date) !== k.weekday) fail(400, "notClassDay");
  const input = await body(c, occurrenceInput);
  await c
    .get("db")
    .insert(s.classOccurrences)
    .values({ classId: k.id, date, ...input, updatedBy: staffId })
    .onConflictDoUpdate({
      target: [s.classOccurrences.classId, s.classOccurrences.date],
      set: { cancelled: input.cancelled, note: input.note ?? null, updatedBy: staffId, updatedAt: new Date() },
    });
  return c.json({ ...input, note: input.note ?? null });
});

export const presentOn = (classId: string, date: string) =>
  sql<boolean>`exists (select 1 from student_attendance x where x.class_id = ${classId} and x.date = ${date} and x.student_id = ${s.students.id})`;

/** Roll call sheet: the active students (and anyone already marked on it, even if they left since) and who is present. */
classesRoutes.get("/academies/:id/classes/:classId/attendance", async (c) => {
  const a = await staffAcademy(c, c.req.param("id"));
  const k = await findClass(c, a.id, c.req.param("classId"));
  const date = attendanceInput.shape.date.parse(c.req.query("date"));
  const students = await c
    .get("db")
    .select({ id: s.students.id, name: s.students.name, belt: s.students.belt, stripes: s.students.stripes, present: presentOn(k.id, date) })
    .from(s.students)
    .where(and(eq(s.students.academyId, a.id), or(eq(s.students.active, true), presentOn(k.id, date))))
    .orderBy(asc(s.students.name));
  return c.json({ class: k, date, ...(await occurrence(c, k.id, date)), students });
});

/** Who was marked present today (the day of the device's time zone), each student once. */
classesRoutes.get("/academies/:id/attendance/today", async (c) => {
  const a = await staffAcademy(c, c.req.param("id"));
  const rows = await c
    .get("db")
    .selectDistinct({ id: s.students.id, name: s.students.name, belt: s.students.belt, stripes: s.students.stripes })
    .from(s.studentAttendance)
    .innerJoin(s.students, eq(s.students.id, s.studentAttendance.studentId))
    .where(and(eq(s.students.academyId, a.id), eq(s.studentAttendance.date, localParts(new Date(), timeZone(c)).date)))
    .orderBy(asc(s.students.name));
  return c.json(rows);
});

/**
 * Classes of the last 7 days that already started and have no roll call yet, latest first. Listed on the
 * academy page so nothing is forgotten.
 */
classesRoutes.get("/academies/:id/attendance/pending", async (c) => {
  const a = await staffAcademy(c, c.req.param("id"));
  const tz = timeZone(c);
  const db = c.get("db");
  const now = localParts(new Date(), tz);
  const from = new Date(new Date(`${now.date}T12:00:00Z`).getTime() - 7 * DAY).toISOString().slice(0, 10);
  const classes = await db
    .select({ ...classColumns, createdAt: s.academyClasses.createdAt })
    .from(s.academyClasses)
    .where(and(eq(s.academyClasses.academyId, a.id), isNull(s.academyClasses.archivedAt)));
  const ofAcademy = eq(s.academyClasses.academyId, a.id);
  const taken = await db
    .selectDistinct({ classId: s.studentAttendance.classId, date: s.studentAttendance.date })
    .from(s.studentAttendance)
    .innerJoin(s.academyClasses, eq(s.academyClasses.id, s.studentAttendance.classId))
    .where(and(ofAcademy, gte(s.studentAttendance.date, from)));
  // A saved roll call leaves a row here even when nobody came; so does a cancelled date.
  // shortcut: a date cancelled and then restored counts as done; give occurrences a "called" mark if that matters.
  const touched = await db
    .select({ classId: s.classOccurrences.classId, date: s.classOccurrences.date })
    .from(s.classOccurrences)
    .innerJoin(s.academyClasses, eq(s.academyClasses.id, s.classOccurrences.classId))
    .where(and(ofAcademy, gte(s.classOccurrences.date, from)));
  const done = new Set([...taken, ...touched].map((x) => `${x.classId}/${x.date}`));

  const pending = [];
  for (let t = new Date(`${now.date}T12:00:00Z`).getTime(); ; t -= DAY) {
    const date = new Date(t).toISOString().slice(0, 10);
    if (date < from) break;
    for (const { createdAt, ...k } of classes) {
      const started = date < now.date || minutesOf(k.startTime) <= now.minutes;
      // A class added to the timetable today did not happen last week.
      const existed = localParts(createdAt, tz).date <= date;
      if (k.weekday === isoWeekday(date) && started && existed && !done.has(`${k.id}/${date}`)) pending.push({ class: k, date });
    }
  }
  return c.json(pending);
});

/**
 * Saves one person's sheet for one date: the names ticked on it are present, the ones they un-ticked are
 * not. It is not the whole list: students confirm their own names at the tablet (routes/kiosk.ts) while a
 * coach has the sheet open, and a save that replaced the list would take those names off.
 */
classesRoutes.put("/academies/:id/classes/:classId/attendance", async (c) => {
  const staffId = viewer(c);
  const db = c.get("db");
  const a = await staffAcademy(c, c.req.param("id"));
  const k = await findClass(c, a.id, c.req.param("classId"));
  const { date, studentIds, untickedIds, topic } = await body(c, attendanceInput);
  checkRollCallDate(k, date);

  const ids = [...new Set(studentIds)];
  if (ids.length) {
    const known = await db
      .select({ id: s.students.id })
      .from(s.students)
      .where(and(eq(s.students.academyId, a.id), inArray(s.students.id, ids)));
    if (known.length !== ids.length) fail(400, "rollCallOwnStudents");
  }

  // The sheet is saved as a whole: what came off and what went on happen together or not at all.
  await db.transaction(async (tx) => {
    if (untickedIds.length) await tx.delete(s.studentAttendance).where(and(eq(s.studentAttendance.classId, k.id), eq(s.studentAttendance.date, date), inArray(s.studentAttendance.studentId, untickedIds)));
    if (ids.length) await tx.insert(s.studentAttendance).values(ids.map((studentId) => ({ classId: k.id, date, studentId }))).onConflictDoNothing();
    await tx
      .insert(s.classOccurrences)
      .values({ classId: k.id, date, topic: topic ?? null, updatedBy: staffId })
      .onConflictDoUpdate({ target: [s.classOccurrences.classId, s.classOccurrences.date], set: { topic: topic ?? null, updatedBy: staffId, updatedAt: new Date() } });
  });
  return c.json({ present: ids.length });
});
