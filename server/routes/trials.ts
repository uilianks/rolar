// Trial classes. An academy whose owner opens its public page gets an address without login (/a/slug)
// where a visitor picks a class and leaves a name and a phone number; the request goes to that academy's
// staff, who confirm it, mark whether the visitor came and make the student's record from it.
import { createHmac } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { html } from "hono/html";
import { z } from "zod";

import { TRIAL_DAYS_AHEAD, TRIAL_KEPT_DAYS, trialInput, trialStatusInput } from "../../src/shared/domain";
import type { Db } from "../db/client";
import * as s from "../db/schema";
import { type AppEnv, body, fail, t } from "../http";
import { notify } from "../notify";
import { requireOwner, requireStaff } from "./academies";
import { isoWeekday, localParts, minutesOf, timeZone } from "./classes";

export const trialsRoutes = new Hono<AppEnv>();

const DAY = 86_400_000;
export const plusDays = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);

/** A form anyone can send: at most this many requests in 24 hours from one sender, and to one academy. */
const SENDER_LIMIT = 5;
const ACADEMY_LIMIT = 40;

/** What an academy shows on its public page: what it gave to be found by, never its e-mail or anything about its students. */
const pageColumns = {
  id: s.academies.id,
  name: s.academies.name,
  slug: s.academies.slug,
  affiliation: s.academies.affiliation,
  address: s.academies.address,
  postalCode: s.academies.postalCode,
  city: s.academies.city,
  country: s.academies.country,
  phone: s.academies.phone,
  website: s.academies.website,
  instagram: s.academies.instagram,
};

/** Approved, and its owner opened the page. For a visitor, any other academy does not exist. */
const isPublic = and(eq(s.academies.status, "approved"), eq(s.academies.trialsOpen, true));

async function publicAcademy(db: Db, slug: string) {
  const [a] = await db.select(pageColumns).from(s.academies).where(and(eq(s.academies.slug, slug), isPublic));
  if (!a) fail(404, "academyNotFound");
  return a;
}

/**
 * What a visitor can pick: each date, in the next two weeks, of a class open to trials, except the ones
 * cancelled and the ones of today that already started (`tz`: the visitor's clock, where the academy is).
 */
async function openSlots(db: Db, academyId: string, tz: string) {
  const classes = await db
    .select({ id: s.academyClasses.id, weekday: s.academyClasses.weekday, startTime: s.academyClasses.startTime, durationMin: s.academyClasses.durationMin, title: s.academyClasses.title, kind: s.academyClasses.kind })
    .from(s.academyClasses)
    .where(and(eq(s.academyClasses.academyId, academyId), eq(s.academyClasses.trial, true), isNull(s.academyClasses.archivedAt)))
    .orderBy(asc(s.academyClasses.startTime));
  if (!classes.length) return [];
  const now = localParts(new Date(), tz);
  const days = Array.from({ length: TRIAL_DAYS_AHEAD + 1 }, (_, i) => plusDays(now.date, i));
  const off = await db
    .select({ classId: s.classOccurrences.classId, date: s.classOccurrences.date })
    .from(s.classOccurrences)
    .where(and(inArray(s.classOccurrences.classId, classes.map((k) => k.id)), eq(s.classOccurrences.cancelled, true), gte(s.classOccurrences.date, now.date)));
  const cancelled = new Set(off.map((o) => `${o.classId} ${o.date}`));
  return days.flatMap((date) =>
    classes
      .filter((k) => k.weekday === isoWeekday(date) && !cancelled.has(`${k.id} ${date}`) && (date > now.date || minutesOf(k.startTime) > now.minutes))
      .map((k) => ({ classId: k.id, date, title: k.title, startTime: k.startTime, durationMin: k.durationMin, kind: k.kind })),
  );
}

/**
 * Erases the requests whose class was more than 90 days ago, unless a student's record was made from them
 * (then the record holds the data, and erasing it erases the request).
 * shortcut: runs when someone asks for a trial or staff open a list, not by the clock; move it to a scheduled job once the app has one.
 */
const purge = (db: Db) =>
  db.delete(s.trialRequests).where(and(lt(s.trialRequests.date, plusDays(new Date().toISOString().slice(0, 10), -TRIAL_KEPT_DAYS)), ne(s.trialRequests.status, "joined")));

// ---------- Without login ----------

/** The academies with a public page, by name or city. */
trialsRoutes.get("/public/academies", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 60);
  const pattern = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await c
    .get("db")
    .select({ name: s.academies.name, slug: s.academies.slug, city: s.academies.city, country: s.academies.country })
    .from(s.academies)
    .where(and(isPublic, q ? or(ilike(s.academies.name, pattern), ilike(s.academies.city, pattern)) : undefined))
    .orderBy(asc(s.academies.name))
    .limit(30);
  return c.json(rows);
});

trialsRoutes.get("/public/academies/:slug", async (c) => {
  const db = c.get("db");
  const { id, ...academy } = await publicAcademy(db, c.req.param("slug"));
  return c.json({ academy, slots: await openSlots(db, id, timeZone(c)) });
});

/**
 * What a link-preview robot (WhatsApp, Instagram) reads when the academy's address is shared: its name
 * and the invitation. People get the app itself; scripts/vercel-output.mjs sends only those robots here.
 */
trialsRoutes.get("/public/academies/:slug/preview", async (c) => {
  const a = await publicAcademy(c.get("db"), c.req.param("slug"));
  const m = t(c).trialPage;
  const [title, text, url] = [m.previewTitle(a.name), m.previewText(a.name, a.city), `${c.get("baseUrl")}/a/${a.slug}`];
  return c.html(
    html`<!doctype html>
<html lang="${c.get("locale")}">
  <head>
    <meta charset="utf-8" />
    <title>${title}</title>
    <meta name="description" content="${text}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Rolar" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${text}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${c.get("baseUrl")}/icons/icon-512.png" />
    <meta name="twitter:card" content="summary" />
  </head>
  <body>
    <h1>${title}</h1>
    <p>${text}</p>
    <a href="${url}">${url}</a>
  </body>
</html>`,
  );
});

trialsRoutes.post("/public/academies/:slug/trials", async (c) => {
  const db = c.get("db");
  const a = await publicAcademy(db, c.req.param("slug"));
  const { website, ...input } = await body(c, trialInput);
  // A robot filled in the field people never see: it hears "done" and nothing is kept.
  if (website) return c.json({ ok: true }, 201);
  const slot = (await openSlots(db, a.id, timeZone(c))).find((x) => x.classId === input.classId && x.date === input.date);
  if (!slot) fail(409, "trialSlotGone");

  // Sent twice (a second tap, a second try): one request is enough.
  const [again] = await db
    .select({ id: s.trialRequests.id })
    .from(s.trialRequests)
    .where(and(eq(s.trialRequests.academyId, a.id), eq(s.trialRequests.classId, input.classId), eq(s.trialRequests.date, input.date), eq(s.trialRequests.phone, input.phone)))
    .limit(1);
  if (again) return c.json({ ok: true }, 201);

  // The sender's address is kept only as a keyed hash, enough to count and useless to find anyone by.
  const address = c.req.header("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  const senderHash = createHmac("sha256", c.get("auth").options.secret).update(`trial:${address}`).digest("hex").slice(0, 32);
  const lastDay = (where: ReturnType<typeof eq>) =>
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.trialRequests)
      .where(and(where, gte(s.trialRequests.createdAt, new Date(Date.now() - DAY))));
  const [[sent], [received]] = await Promise.all([lastDay(eq(s.trialRequests.senderHash, senderHash)), lastDay(eq(s.trialRequests.academyId, a.id))]);
  if (sent.n >= SENDER_LIMIT || received.n >= ACADEMY_LIMIT) fail(429, "trialsTooMany");

  await db.insert(s.trialRequests).values({ ...input, note: input.note ?? null, academyId: a.id, senderHash });
  await purge(db);

  const staff = await db
    .select({ userId: s.academyMembers.userId, role: s.academyMembers.role, email: s.user.email })
    .from(s.academyMembers)
    .innerJoin(s.user, eq(s.user.id, s.academyMembers.userId))
    .where(and(eq(s.academyMembers.academyId, a.id), eq(s.academyMembers.status, "active"), inArray(s.academyMembers.role, ["owner", "coach"])));
  const told = await notify(db, "trial_request", null, staff.map((m) => m.userId), a.id, { collapse: true });
  // By e-mail too, for an owner who does not have the app open: once per burst, like the notification, and
  // without the visitor's name or number (those stay in the app). A failed e-mail does not lose the request.
  const owner = staff.find((m) => m.role === "owner" && told.includes(m.userId));
  if (owner) {
    const m = t(c).trialEmail;
    const day = new Intl.DateTimeFormat(c.get("locale"), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${input.date}T12:00:00Z`));
    await c
      .get("mail")({ to: owner.email, subject: m.subject(a.name), text: m.text({ class: slot.title, day, time: slot.startTime, url: `${c.get("baseUrl")}/academia/${a.slug}/experimentais` }) })
      .catch((e) => console.error(e));
  }
  return c.json({ ok: true }, 201);
});

// ---------- For the academy's staff ----------

const trialColumns = {
  id: s.trialRequests.id,
  classId: s.trialRequests.classId,
  date: s.trialRequests.date,
  name: s.trialRequests.name,
  phone: s.trialRequests.phone,
  note: s.trialRequests.note,
  status: s.trialRequests.status,
  studentId: s.trialRequests.studentId,
  createdAt: s.trialRequests.createdAt,
  title: s.academyClasses.title,
  startTime: s.academyClasses.startTime,
};

trialsRoutes.get("/academies/:id/trials", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const db = c.get("db");
  await purge(db);
  const rows = await db
    .select(trialColumns)
    .from(s.trialRequests)
    .innerJoin(s.academyClasses, eq(s.academyClasses.id, s.trialRequests.classId))
    .where(eq(s.trialRequests.academyId, a.id))
    .orderBy(desc(s.trialRequests.date), desc(s.academyClasses.startTime), desc(s.trialRequests.createdAt))
    .limit(300);
  return c.json(rows);
});

async function findTrial(db: Db, academyId: string, trialId: string) {
  const [trial] = await db
    .select({ id: s.trialRequests.id, status: s.trialRequests.status })
    .from(s.trialRequests)
    .where(and(eq(s.trialRequests.id, trialId), eq(s.trialRequests.academyId, academyId)));
  if (!trial) fail(404, "trialNotFound");
  return trial;
}

/** Confirmed, came, missed (or back to waiting). "Joined" is set by making the student's record (POST …/students?trial=). */
trialsRoutes.patch("/academies/:id/trials/:trialId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const db = c.get("db");
  const trial = await findTrial(db, a.id, c.req.param("trialId"));
  const { status } = await body(c, trialStatusInput);
  if (trial.status === "joined") fail(409, "trialJoined");
  await db.update(s.trialRequests).set({ status }).where(eq(s.trialRequests.id, trial.id));
  return c.json({ id: trial.id, status });
});

trialsRoutes.delete("/academies/:id/trials/:trialId", async (c) => {
  const { a } = await requireStaff(c, c.req.param("id"));
  const db = c.get("db");
  const trial = await findTrial(db, a.id, c.req.param("trialId"));
  await db.delete(s.trialRequests).where(eq(s.trialRequests.id, trial.id));
  return c.body(null, 204);
});

/** The owner opens or closes the academy's public page; closed, its address answers "not found" and takes no requests. */
trialsRoutes.put("/academies/:id/public-page", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const { open } = await body(c, z.object({ open: z.boolean() }));
  await c.get("db").update(s.academies).set({ trialsOpen: open }).where(eq(s.academies.id, a.id));
  return c.json({ trialsOpen: open });
});
