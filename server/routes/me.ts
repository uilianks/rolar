import { and, eq, inArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";


import { AVATAR_MAX_BYTES, avatarInput, profileInput, profilePatch } from "../../src/shared/domain";
import type { Db } from "../db/client";
import * as s from "../db/schema";
import { type AppEnv, body, fail, isUniqueViolation, viewer } from "../http";
import { readAvatar, removeAvatar, saveAvatar } from "../avatars";
import { NOTIFICATION_TYPES } from "../notify";
import { canHaveAvatar, ownRecords } from "../policies";
import { standingOf } from "./billing";
import { historyOf } from "./students";

// The database keeps notices of kinds the app no longer has (social, student notices): neither listed nor counted.
const shown = inArray(s.notifications.type, [...NOTIFICATION_TYPES]);

export const me = new Hono<AppEnv>();

/** What waits for an admin: drives the badge on the admin link. */
async function adminQueue(db: Db) {
  const [[{ pendingAcademies }], [{ openReports }]] = await Promise.all([
    db.select({ pendingAcademies: sql<number>`count(*)::int` }).from(s.academies).where(eq(s.academies.status, "pending")),
    // One per reported target: several reports on the same profile are one decision.
    db
      .select({ openReports: sql<number>`count(distinct (${s.reports.targetType}, ${s.reports.targetId}))::int` })
      .from(s.reports)
      .where(eq(s.reports.status, "open")),
  ]);
  return { pendingAcademies, openReports };
}

me.get("/", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const [u] = await db.select().from(s.user).where(eq(s.user.id, userId));
  const [profile] = await db.select().from(s.profiles).where(eq(s.profiles.userId, userId));
  const memberships = await db
    .select({
      academy: { id: s.academies.id, name: s.academies.name, slug: s.academies.slug, status: s.academies.status },
      role: s.academyMembers.role,
      status: s.academyMembers.status,
    })
    .from(s.academyMembers)
    .innerJoin(s.academies, eq(s.academies.id, s.academyMembers.academyId))
    // Staff only: a "student" row is from when students had accounts.
    .where(and(eq(s.academyMembers.userId, userId), inArray(s.academyMembers.role, ["owner", "coach"])))
    .orderBy(s.academyMembers.createdAt);
  // The records the academies keep under this e-mail: what the person reads as a student.
  const students = await db
    .select({ id: s.students.id, name: s.students.name, belt: s.students.belt, stripes: s.students.stripes, academy: { id: s.academies.id, name: s.academies.name, slug: s.academies.slug } })
    .from(s.students)
    .innerJoin(s.academies, eq(s.academies.id, s.students.academyId))
    .where(and(ownRecords(c.get("email")), eq(s.academies.status, "approved")))
    .orderBy(s.academies.name, s.students.name);
  const flags = await db
    .select({ key: s.featureFlags.key })
    .from(s.featureFlags)
    .where(or(eq(s.featureFlags.enabledForAll, true), sql`${userId} = any(${s.featureFlags.userIds})`));
  const [{ unread }] = await db
    .select({ unread: sql<number>`count(*)::int` })
    .from(s.notifications)
    .where(and(eq(s.notifications.userId, userId), shown, sql`${s.notifications.readAt} is null`));
  return c.json({
    user: { id: u.id, email: u.email, name: u.name, image: u.image },
    profile: profile ?? null,
    memberships,
    students,
    flags: flags.map((f) => f.key),
    unreadNotifications: unread,
    admin: c.get("isAdmin") ? await adminQueue(db) : null,
  });
});

/** What a student reads of their own record. How to reach them and what the staff noted about them stay with the staff. */
const ownColumns = {
  id: s.students.id,
  name: s.students.name,
  belt: s.students.belt,
  stripes: s.students.stripes,
  joinedOn: s.students.joinedOn,
  active: s.students.active,
  leftOn: s.students.leftOn,
  frozenFrom: s.students.frozenFrom,
  frozenUntil: s.students.frozenUntil,
  checkInCode: s.students.checkInCode,
  healthConsentOn: s.students.healthConsentOn,
  createdAt: s.students.createdAt,
};

/**
 * One of the person's own records, as its student reads it: the belt and its graduations, the classes they
 * came to, their events and body measurements, and their fees (the plan, where they stand, each payment
 * without the owner's note on it). Nobody else's record answers here: an id that is not theirs is not found.
 */
me.get("/students/:studentId", async (c) => {
  viewer(c);
  const db = c.get("db");
  const [own] = await db
    .select({ record: ownColumns, academyId: s.students.academyId, planId: s.students.planId, payerId: s.students.payerId })
    .from(s.students)
    .innerJoin(s.academies, eq(s.academies.id, s.students.academyId))
    .where(and(eq(s.students.id, c.req.param("studentId")), ownRecords(c.get("email")), eq(s.academies.status, "approved")));
  if (!own) fail(404, "studentNotFound");
  const { record: st, academyId } = own;
  const { payments, ...standing } = await standingOf(db, { ...st, academyId, planId: own.planId, payerId: own.payerId });
  return c.json({
    ...st,
    ...(await historyOf(db, academyId, st)),
    fees: {
      ...standing,
      payments: payments.map((p) => ({ id: p.id, amountCents: p.amountCents, method: p.method, paidOn: p.paidOn, coversFrom: p.coversFrom, months: p.months })),
    },
  });
});

/** Onboarding: creates the profile once. Birth year cannot change afterwards (age rules depend on it). */
me.post("/profile", async (c) => {
  const userId = viewer(c);
  const input = await body(c, profileInput);
  const db = c.get("db");
  try {
    const [profile] = await db.insert(s.profiles).values({ ...input, userId }).returning();
    await db.update(s.user).set({ name: input.name }).where(eq(s.user.id, userId));
    return c.json(profile, 201);
  } catch (e) {
    if (isUniqueViolation(e)) fail(409, "profileExists");
    throw e;
  }
});

me.patch("/profile", async (c) => {
  const userId = viewer(c);
  const input = await body(c, profilePatch);
  const db = c.get("db");
  try {
    // An empty change is not an error: answer with the profile as it is.
    const [profile] = Object.keys(input).length
      ? await db.update(s.profiles).set(input).where(eq(s.profiles.userId, userId)).returning()
      : await db.select().from(s.profiles).where(eq(s.profiles.userId, userId));
    if (!profile) fail(404, "completeSignup");
    return c.json(profile);
  } catch (e) {
    if (isUniqueViolation(e)) fail(409, "usernameTaken");
    throw e;
  }
});

// The first bytes of each accepted format: the declared type alone is not trusted.
const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

/** Sets the profile photo (the app sends it already cropped and resized). */
me.put("/avatar", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const { image } = await body(c, avatarInput);
  const [p] = await db.select({ birthYear: s.profiles.birthYear }).from(s.profiles).where(eq(s.profiles.userId, userId));
  if (!p) fail(404, "completeSignup");
  if (!canHaveAvatar(p.birthYear)) fail(403, "minorsNoAvatar");
  const [, mime, data] = image.match(/^data:(image\/[a-z]+);base64,(.*)$/)!;
  const bytes = Buffer.from(data, "base64");
  if (bytes.length > AVATAR_MAX_BYTES) fail(400, "imageTooLarge");
  if (!SIGNATURES[mime]?.(bytes)) fail(400, "invalidImage");
  return c.json({ avatarUrl: await saveAvatar(db, userId, mime, bytes) });
});

me.delete("/avatar", async (c) => {
  await removeAvatar(c.get("db"), viewer(c));
  return c.body(null, 204);
});

me.get("/notifications", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const rows = await db
    .select({
      id: s.notifications.id,
      type: s.notifications.type,
      targetId: s.notifications.targetId,
      readAt: s.notifications.readAt,
      createdAt: s.notifications.createdAt,
      actor: { id: s.profiles.userId, name: s.profiles.name, username: s.profiles.username, avatarUrl: s.profiles.avatarUrl },
    })
    .from(s.notifications)
    .leftJoin(s.profiles, eq(s.profiles.userId, s.notifications.actorId))
    .where(and(eq(s.notifications.userId, userId), shown))
    .orderBy(sql`${s.notifications.createdAt} desc`)
    .limit(50);
  return c.json(rows.map((n) => ({ ...n, actor: n.actor?.id ? n.actor : null })));
});

me.post("/notifications/read", async (c) => {
  const userId = viewer(c);
  await c
    .get("db")
    .update(s.notifications)
    .set({ readAt: new Date() })
    .where(and(eq(s.notifications.userId, userId), sql`${s.notifications.readAt} is null`));
  return c.body(null, 204);
});

/** GDPR art. 15/20: everything stored about the user, as JSON. */
me.get("/export", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const [u] = await db.select({ id: s.user.id, email: s.user.email, name: s.user.name, createdAt: s.user.createdAt }).from(s.user).where(eq(s.user.id, userId));
  const data = {
    exportedAt: new Date().toISOString(),
    user: u,
    profile: (await db.select().from(s.profiles).where(eq(s.profiles.userId, userId)))[0] ?? null,
    sessions: await db.select().from(s.sessions).where(eq(s.sessions.userId, userId)),
    comments: await db.select().from(s.comments).where(eq(s.comments.userId, userId)),
    reactions: await db.select().from(s.reactions).where(eq(s.reactions.userId, userId)),
    follows: await db.select().from(s.follows).where(or(eq(s.follows.followerId, userId), eq(s.follows.followeeId, userId))),
    blocks: await db.select().from(s.blocks).where(eq(s.blocks.blockerId, userId)),
    memberships: await db.select().from(s.academyMembers).where(eq(s.academyMembers.userId, userId)),
    promotions: await db.select().from(s.promotions).where(eq(s.promotions.userId, userId)),
    reports: await db.select().from(s.reports).where(eq(s.reports.reporterId, userId)),
    attendance: await db.select().from(s.attendance).where(eq(s.attendance.userId, userId)),
    checkins: await db.select().from(s.checkins).where(eq(s.checkins.userId, userId)),
    events: await db.select().from(s.eventAttendees).where(eq(s.eventAttendees.userId, userId)),
    payments: await db.select().from(s.payments).where(eq(s.payments.userId, userId)),
    // Academy records made from this account when students stopped signing in.
    studentRecords: await db.select().from(s.students).where(eq(s.students.userId, userId)),
    techniques: await db.select().from(s.techniques).where(eq(s.techniques.authorId, userId)),
    knownTechniques: await db.select().from(s.knownTechniques).where(eq(s.knownTechniques.userId, userId)),
    techniqueNotes: await db.select().from(s.techniqueNotes).where(eq(s.techniqueNotes.userId, userId)),
    avatar: await readAvatar(db, userId).then((a) => (a ? { mime: a.mime, data: Buffer.from(a.bytes).toString("base64") } : null)),
  };
  c.header("Content-Disposition", 'attachment; filename="rolar-dados.json"');
  return c.json(data);
});

/** GDPR art. 17 / store requirement: deleting the user cascades to all of their data. */
me.delete("/", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  await db.delete(s.user).where(eq(s.user.id, userId));
  return c.body(null, 204);
});
