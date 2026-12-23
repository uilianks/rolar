import { and, asc, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { attendeeInput, eventInput, RESULTS } from "../../src/shared/domain";
import * as s from "../db/schema";
import { type AppEnv, body, fail, viewer } from "../http";
import { requireReader, requireStaff } from "./academies";
import { findStudent } from "./students";

/** Academy calendar: weekly classes with their per-date changes, and events (competitions, seminars…). */
export const calendarRoutes = new Hono<AppEnv>();

const eventColumns = {
  id: s.academyEvents.id,
  academyId: s.academyEvents.academyId,
  kind: s.academyEvents.kind,
  title: s.academyEvents.title,
  description: s.academyEvents.description,
  startsAt: s.academyEvents.startsAt,
  endsAt: s.academyEvents.endsAt,
  location: s.academyEvents.location,
  url: s.academyEvents.url,
  signupUntil: s.academyEvents.signupUntil,
  going: sql<number>`(select count(*)::int from event_students x where x.event_id = ${s.academyEvents.id})`,
};

const range = z.object({ from: z.iso.date(), to: z.iso.date() }).refine((r) => r.from <= r.to, "dateRange");

/**
 * Everything to draw a month: the weekly classes (the client repeats them over the dates), the
 * per-date changes (cancellations, notes, topics) and the events.
 */
calendarRoutes.get("/academies/:id/calendar", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const { from, to } = range.parse({ from: c.req.query("from"), to: c.req.query("to") });
  const db = c.get("db");
  const classes = await db
    .select({
      id: s.academyClasses.id,
      academyId: s.academyClasses.academyId,
      weekday: s.academyClasses.weekday,
      startTime: s.academyClasses.startTime,
      durationMin: s.academyClasses.durationMin,
      title: s.academyClasses.title,
      kind: s.academyClasses.kind,
    })
    .from(s.academyClasses)
    .where(and(eq(s.academyClasses.academyId, a.id), sql`${s.academyClasses.archivedAt} is null`))
    .orderBy(asc(s.academyClasses.startTime));
  const occurrences = await db
    .select({
      classId: s.classOccurrences.classId,
      date: s.classOccurrences.date,
      cancelled: s.classOccurrences.cancelled,
      note: s.classOccurrences.note,
      topic: s.classOccurrences.topic,
    })
    .from(s.classOccurrences)
    .innerJoin(s.academyClasses, eq(s.academyClasses.id, s.classOccurrences.classId))
    .where(and(eq(s.academyClasses.academyId, a.id), gte(s.classOccurrences.date, from), lte(s.classOccurrences.date, to)));
  const events = await db
    .select(eventColumns)
    .from(s.academyEvents)
    // Events are stored as instants; a day of margin on each side covers every time zone.
    .where(
      and(
        eq(s.academyEvents.academyId, a.id),
        gte(s.academyEvents.startsAt, new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000)),
        lte(s.academyEvents.startsAt, new Date(Date.parse(`${to}T00:00:00Z`) + 2 * 86_400_000)),
      ),
    )
    .orderBy(asc(s.academyEvents.startsAt));
  return c.json({ classes, occurrences, events });
});

/** Upcoming events for the academy page. The students read them too; who is going is on the event's own page, for the staff. */
calendarRoutes.get("/academies/:id/events", async (c) => {
  const a = await requireReader(c, c.req.param("id"));
  const rows = await c
    .get("db")
    .select(eventColumns)
    .from(s.academyEvents)
    .where(and(eq(s.academyEvents.academyId, a.id), gte(s.academyEvents.startsAt, new Date(Date.now() - 86_400_000))))
    .orderBy(asc(s.academyEvents.startsAt))
    .limit(20);
  return c.json(rows);
});

/** The event and the students going to it, with division and result. */
calendarRoutes.get("/academies/:id/events/:eventId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const db = c.get("db");
  const [e] = await db
    .select(eventColumns)
    .from(s.academyEvents)
    .where(and(eq(s.academyEvents.id, c.req.param("eventId")), eq(s.academyEvents.academyId, a.id)));
  if (!e) fail(404, "eventNotFound");
  const attendees = await db
    .select({
      id: s.students.id,
      name: s.students.name,
      belt: s.students.belt,
      stripes: s.students.stripes,
      category: s.eventStudents.category,
      result: s.eventStudents.result,
    })
    .from(s.eventStudents)
    .innerJoin(s.students, eq(s.students.id, s.eventStudents.studentId))
    .where(eq(s.eventStudents.eventId, e.id))
    .orderBy(asc(s.students.name));
  return c.json({ ...e, attendees });
});

calendarRoutes.post("/academies/:id/events", async (c) => {
  const staffId = viewer(c);
  const { a } = await requireStaff(c, c.req.param("id"));
  const input = await body(c, eventInput);
  const db = c.get("db");
  const [e] = await db
    .insert(s.academyEvents)
    .values({ ...input, startsAt: new Date(input.startsAt), endsAt: input.endsAt ? new Date(input.endsAt) : null, academyId: a.id, createdBy: staffId })
    .returning({ id: s.academyEvents.id });
  return c.json(e, 201);
});

calendarRoutes.put("/academies/:id/events/:eventId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const input = await body(c, eventInput);
  const [e] = await c
    .get("db")
    .update(s.academyEvents)
    .set({
      ...input,
      description: input.description ?? null,
      location: input.location ?? null,
      url: input.url ?? null,
      signupUntil: input.signupUntil ?? null,
      startsAt: new Date(input.startsAt),
      endsAt: input.endsAt ? new Date(input.endsAt) : null,
    })
    .where(and(eq(s.academyEvents.id, c.req.param("eventId")), eq(s.academyEvents.academyId, a.id)))
    .returning({ id: s.academyEvents.id });
  if (!e) fail(404, "eventNotFound");
  return c.json(e);
});

calendarRoutes.delete("/academies/:id/events/:eventId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  await c
    .get("db")
    .delete(s.academyEvents)
    .where(and(eq(s.academyEvents.id, c.req.param("eventId")), eq(s.academyEvents.academyId, a.id)));
  return c.body(null, 204);
});

/** An event of the academy and one of its students, for the routes that put the two together. */
async function eventAndStudent(c: Parameters<typeof viewer>[0]) {
  const { a } = await requireStaff(c, c.req.param("id")!);
  const [e] = await c
    .get("db")
    .select({ id: s.academyEvents.id, startsAt: s.academyEvents.startsAt, kind: s.academyEvents.kind })
    .from(s.academyEvents)
    .where(and(eq(s.academyEvents.id, c.req.param("eventId")!), eq(s.academyEvents.academyId, a.id)));
  if (!e) fail(404, "eventNotFound");
  return { e, student: await findStudent(c, a.id, c.req.param("studentId")!) };
}

/** Staff put a student on the event's list (who is competing, who is coming), or change their division. */
calendarRoutes.put("/academies/:id/events/:eventId/attendees/:studentId", async (c) => {
  const { e, student } = await eventAndStudent(c);
  const { category } = await body(c, attendeeInput);
  await c
    .get("db")
    .insert(s.eventStudents)
    .values({ eventId: e.id, studentId: student.id, category: category ?? null })
    .onConflictDoUpdate({ target: [s.eventStudents.eventId, s.eventStudents.studentId], set: { category: category ?? null } });
  return c.body(null, 204);
});

calendarRoutes.delete("/academies/:id/events/:eventId/attendees/:studentId", async (c) => {
  const { e, student } = await eventAndStudent(c);
  await c.get("db").delete(s.eventStudents).where(and(eq(s.eventStudents.eventId, e.id), eq(s.eventStudents.studentId, student.id)));
  return c.body(null, 204);
});

/** After a competition starts, staff record each athlete's result. */
calendarRoutes.put("/academies/:id/events/:eventId/results/:studentId", async (c) => {
  const { e, student } = await eventAndStudent(c);
  if (e.kind !== "competition") fail(400, "resultsOnlyCompetitions");
  if (e.startsAt.getTime() > Date.now()) fail(409, "competitionNotStarted");
  const { result } = await body(c, z.object({ result: z.enum(RESULTS).nullable() }));
  const [row] = await c
    .get("db")
    .update(s.eventStudents)
    .set({ result })
    .where(and(eq(s.eventStudents.eventId, e.id), eq(s.eventStudents.studentId, student.id)))
    .returning({ studentId: s.eventStudents.studentId });
  if (!row) fail(404, "notSignedUp");
  return c.body(null, 204);
});

/** Medal table of the academy for a year: totals and per athlete. */
calendarRoutes.get("/academies/:id/medals", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const year = z.coerce.number().int().min(2000).max(2100).catch(new Date().getUTCFullYear()).parse(c.req.query("year"));
  const rows = await c
    .get("db")
    .select({
      id: s.students.id,
      name: s.students.name,
      belt: s.students.belt,
      gold: sql<number>`count(*) filter (where ${s.eventStudents.result} = 'gold')::int`,
      silver: sql<number>`count(*) filter (where ${s.eventStudents.result} = 'silver')::int`,
      bronze: sql<number>`count(*) filter (where ${s.eventStudents.result} = 'bronze')::int`,
    })
    .from(s.eventStudents)
    .innerJoin(s.academyEvents, eq(s.academyEvents.id, s.eventStudents.eventId))
    .innerJoin(s.students, eq(s.students.id, s.eventStudents.studentId))
    .where(
      and(
        eq(s.academyEvents.academyId, a.id),
        isNotNull(s.eventStudents.result),
        sql`extract(year from ${s.academyEvents.startsAt}) = ${year}`,
        sql`${s.eventStudents.result} <> 'participated'`,
      ),
    )
    .groupBy(s.students.id)
    .orderBy(
      desc(sql`count(*) filter (where ${s.eventStudents.result} = 'gold')`),
      desc(sql`count(*) filter (where ${s.eventStudents.result} = 'silver')`),
      desc(sql`count(*) filter (where ${s.eventStudents.result} = 'bronze')`),
      asc(s.students.name),
    );
  const total = rows.reduce((t, r) => ({ gold: t.gold + r.gold, silver: t.silver + r.silver, bronze: t.bronze + r.bronze }), { gold: 0, silver: 0, bronze: 0 });
  return c.json({ year, total, athletes: rows });
});
