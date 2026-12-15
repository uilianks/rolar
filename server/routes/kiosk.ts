// The roll call the students take themselves. Staff hand the device over for one class ("liberar"): from
// then on its session answers nothing but these routes (the gate is in app.ts, the rule in policies.ts)
// until someone gives the PIN chosen at the hand-over. Each student finds their name and confirms it.
import { createHmac, timingSafeEqual } from "node:crypto";

import { and, asc, eq, sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";

import { kioskCheckInInput, kioskInput, kioskUnlockInput } from "../../src/shared/domain";
import * as s from "../db/schema";
import { type AppEnv, body, fail, viewer } from "../http";
import { requireStaff } from "./academies";
import { checkRollCallDate, classColumns, findClass, presentOn } from "./classes";

export const kioskRoutes = new Hono<AppEnv>();

/** Wrong PINs a hand-over takes; the next one ends the session, and staff sign in again. */
const GUESSES = 5;

/** Four digits would be found from a plain hash in no time: this one is keyed with the server's secret, and with the session so the same PIN never looks the same twice. */
const pinHash = (c: Context<AppEnv>, pin: string) => createHmac("sha256", c.get("auth").options.secret).update(`${c.get("sessionId")}:${pin}`).digest("hex");

/** Staff hand this device to the students, for the roll call of one date of a class. */
kioskRoutes.post("/academies/:id/classes/:classId/kiosk", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const k = await findClass(c, a.id, c.req.param("classId"));
  const { date, pin } = await body(c, kioskInput);
  checkRollCallDate(k, date);
  await c
    .get("db")
    .update(s.session)
    .set({ kioskClassId: k.id, kioskDate: date, kioskPin: pinHash(c, pin), kioskFailures: 0 })
    .where(eq(s.session.id, c.get("sessionId")!));
  return c.body(null, 204);
});

/** The roll call this device was handed over for. To a session that was not handed over, these routes do not exist. */
async function handedOver(c: Context<AppEnv>) {
  viewer(c);
  const [k] = await c
    .get("db")
    .select({ classId: s.session.kioskClassId, date: s.session.kioskDate, pin: s.session.kioskPin })
    .from(s.session)
    .where(eq(s.session.id, c.get("sessionId")!));
  if (!k?.classId || !k.date || !k.pin) fail(404, "routeNotFound");
  return { classId: k.classId, date: k.date, pin: k.pin };
}

/** What the students' screen shows: the class, and the names to find one's own among (name and belt, nothing else of the record). */
kioskRoutes.get("/kiosk", async (c) => {
  const k = await handedOver(c);
  const db = c.get("db");
  const [found] = await db
    .select({ class: classColumns, academy: { name: s.academies.name, slug: s.academies.slug } })
    .from(s.academyClasses)
    .innerJoin(s.academies, eq(s.academies.id, s.academyClasses.academyId))
    .where(eq(s.academyClasses.id, k.classId));
  if (!found) fail(404, "classNotFound");
  const students = await db
    .select({ id: s.students.id, name: s.students.name, belt: s.students.belt, stripes: s.students.stripes, present: presentOn(k.classId, k.date) })
    .from(s.students)
    .where(and(eq(s.students.academyId, found.class.academyId), eq(s.students.active, true)))
    .orderBy(asc(s.students.name));
  return c.json({ ...found, date: k.date, students });
});

/** A student confirms their own name. */
kioskRoutes.post("/kiosk/check-in", async (c) => {
  const k = await handedOver(c);
  const { studentId } = await body(c, kioskCheckInInput);
  const db = c.get("db");
  // Only a student of the academy the class belongs to.
  const [student] = await db
    .select({ id: s.students.id })
    .from(s.students)
    .innerJoin(s.academyClasses, eq(s.academyClasses.academyId, s.students.academyId))
    .where(and(eq(s.students.id, studentId), eq(s.students.active, true), eq(s.academyClasses.id, k.classId)));
  if (!student) fail(404, "studentNotFound");
  await db.insert(s.studentAttendance).values({ classId: k.classId, date: k.date, studentId: student.id }).onConflictDoNothing();
  return c.body(null, 204);
});

/** Staff take the device back with the PIN. */
kioskRoutes.post("/kiosk/unlock", async (c) => {
  const k = await handedOver(c);
  const { pin } = await body(c, kioskUnlockInput);
  const db = c.get("db");
  const mine = eq(s.session.id, c.get("sessionId")!);
  // Counted before it is looked at, and in the database: guesses sent all at once still add up.
  const [counted] = await db.update(s.session).set({ kioskFailures: sql`${s.session.kioskFailures} + 1` }).where(mine).returning({ guesses: s.session.kioskFailures });
  if (!counted) fail(401, "signIn");
  const right = timingSafeEqual(Buffer.from(pinHash(c, pin)), Buffer.from(k.pin));
  if (right && counted.guesses <= GUESSES) {
    await db.update(s.session).set({ kioskClassId: null, kioskDate: null, kioskPin: null, kioskFailures: 0 }).where(mine);
    return c.body(null, 204);
  }
  if (counted.guesses >= GUESSES) {
    // Whoever is guessing gets the login screen; the hand-over ends with the session.
    await db.delete(s.session).where(mine);
    fail(401, "kioskTooManyGuesses");
  }
  fail(403, "kioskWrongPin", GUESSES - counted.guesses);
});
