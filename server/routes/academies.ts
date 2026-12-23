import { and, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { academyInput } from "../../src/shared/domain";
import * as s from "../db/schema";
import { type AppEnv, body, fail, isUniqueViolation, viewer } from "../http";
import type { Context } from "hono";
import { notify } from "../notify";
import { isActiveOwner, isActiveStaff, membership, ownRecords } from "../policies";

export const academiesRoutes = new Hono<AppEnv>();

export function slugify(name: string) {
  return (
    name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "academia"
  );
}

// "academies.id" is written out: Drizzle drops the table name in single-table queries, and a bare "id" would be the student's.
const studentCount = sql<number>`(select count(*)::int from students x where x.academy_id = academies.id and x.active)`;

/** Public fields; contact channels are shown once the academy is approved. */
const publicColumns = {
  id: s.academies.id,
  name: s.academies.name,
  slug: s.academies.slug,
  affiliation: s.academies.affiliation,
  address: s.academies.address,
  city: s.academies.city,
  country: s.academies.country,
  website: s.academies.website,
  instagram: s.academies.instagram,
  status: s.academies.status,
  trialsOpen: s.academies.trialsOpen,
  studentCount,
};

/**
 * An approved academy can be found by anyone signed in (a coach looks for it to ask to join); one under
 * review, or rejected, only by its staff and admins.
 */
export async function findAcademy(c: Context<AppEnv>, idOrSlug: string) {
  const db = c.get("db");
  const [a] = await db.select(publicColumns).from(s.academies).where(or(eq(s.academies.id, idOrSlug), eq(s.academies.slug, idOrSlug)));
  if (!a) fail(404, "academyNotFound");
  if (a.status !== "approved" && !c.get("isAdmin") && !(await membership(db, a.id, viewer(c)))) fail(404, "academyNotFound");
  return a;
}

/**
 * The academy and the viewer's place on its staff. What is inside an academy is for its active staff; its
 * students read the little `requireReader` opens, and their own records (routes/me.ts).
 */
export async function requireStaff(c: Context<AppEnv>, idOrSlug: string) {
  const a = await findAcademy(c, idOrSlug);
  const m = await membership(c.get("db"), a.id, viewer(c));
  if (!isActiveStaff(m) || a.status !== "approved") fail(403, "academyCoachesOnly");
  return { a, m: m! };
}

export async function requireOwner(c: Context<AppEnv>, idOrSlug: string) {
  const r = await requireStaff(c, idOrSlug);
  if (!isActiveOwner(r.m)) fail(403, "academyOwnerOnly");
  return r;
}

/** The academy, for who may read its timetable and what is coming up: the staff, and the students on its roll. */
export async function requireReader(c: Context<AppEnv>, idOrSlug: string) {
  const a = await findAcademy(c, idOrSlug);
  const db = c.get("db");
  if (a.status === "approved") {
    if (isActiveStaff(await membership(db, a.id, viewer(c)))) return a;
    const [own] = await db.select({ id: s.students.id }).from(s.students).where(and(eq(s.students.academyId, a.id), ownRecords(c.get("email")))).limit(1);
    if (own) return a;
  }
  fail(403, "academyCoachesOnly");
}

export async function adminIds(c: Context<AppEnv>) {
  const emails = c.get("adminEmails");
  if (!emails.length) return [];
  const rows = await c.get("db").select({ id: s.user.id }).from(s.user).where(inArray(sql`lower(${s.user.email})`, emails));
  return rows.map((r) => r.id);
}

academiesRoutes.get("/academies", async (c) => {
  viewer(c);
  const q = (c.req.query("q") ?? "").trim();
  const pattern = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await c
    .get("db")
    .select({ id: s.academies.id, name: s.academies.name, slug: s.academies.slug, city: s.academies.city, country: s.academies.country, studentCount })
    .from(s.academies)
    .where(and(eq(s.academies.status, "approved"), q ? or(ilike(s.academies.name, pattern), ilike(s.academies.city, pattern)) : undefined))
    .orderBy(desc(studentCount))
    .limit(20);
  return c.json(rows);
});

/**
 * Registers an academy for review. The requester is its owner from the start (so they can follow the
 * review), but the academy stays hidden and cannot be used until an admin approves it.
 */
academiesRoutes.post("/academies", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const input = await body(c, academyInput);
  const [open] = await db
    .select({ id: s.academies.id })
    .from(s.academies)
    .where(and(eq(s.academies.createdBy, userId), ne(s.academies.status, "approved")));
  if (open) fail(409, "academyAlreadyOpen");
  const base = slugify(input.name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      // Together or not at all: an academy without its owner could be neither seen nor fixed by anyone.
      const a = await db.transaction(async (tx) => {
        const [created] = await tx.insert(s.academies).values({ ...input, slug, createdBy: userId }).returning();
        await tx.insert(s.academyMembers).values({ academyId: created.id, userId, role: "owner", status: "active" });
        return created;
      });
      await notify(db, "academy_submitted", userId, await adminIds(c), a.id);
      return c.json(a, 201);
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  fail(409, "academySlugFailed");
});

/** The owner corrects a pending or rejected registration; it goes back to the review queue. */
academiesRoutes.put("/academies/:id", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const input = await body(c, academyInput);
  const a = await findAcademy(c, c.req.param("id"));
  if ((await membership(db, a.id, userId))?.role !== "owner") fail(403, "ownerEditsOnly");
  if (a.status === "approved") fail(409, "approvedAcademyLocked");
  const [updated] = await db
    .update(s.academies)
    .set({ ...input, status: "pending", submittedAt: new Date(), reviewNote: null, reviewedBy: null, reviewedAt: null })
    .where(eq(s.academies.id, a.id))
    .returning();
  await notify(db, "academy_submitted", userId, await adminIds(c), a.id);
  return c.json(updated);
});

academiesRoutes.get("/academies/:id", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const a = await findAcademy(c, c.req.param("id"));
  const m = await membership(db, a.id, userId);
  // The owner also sees the registration itself, to follow the review and correct it.
  let registration = null;
  if (m?.role === "owner") {
    [registration] = await db
      .select({
        postalCode: s.academies.postalCode,
        phone: s.academies.phone,
        email: s.academies.email,
        requesterRole: s.academies.requesterRole,
        proof: s.academies.proof,
        submittedAt: s.academies.submittedAt,
        reviewNote: s.academies.reviewNote,
        reviewedAt: s.academies.reviewedAt,
      })
      .from(s.academies)
      .where(eq(s.academies.id, a.id));
  }
  return c.json({ ...a, membership: m ? { role: m.role, status: m.status } : null, registration });
});

/** Asks to join the academy's staff as a coach; the owner decides. */
academiesRoutes.post("/academies/:id/join", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const a = await findAcademy(c, c.req.param("id"));
  if (a.status !== "approved") fail(409, "academyUnderReview");
  const asked = await db
    .insert(s.academyMembers)
    .values({ academyId: a.id, userId, role: "coach", status: "pending" })
    // An account from when students signed in still has its "student" row: the request takes it over.
    .onConflictDoUpdate({
      target: [s.academyMembers.academyId, s.academyMembers.userId],
      set: { role: "coach", status: "pending", planId: null },
      setWhere: eq(s.academyMembers.role, "student"),
    })
    .returning();
  if (asked.length) {
    const owners = await db
      .select({ id: s.academyMembers.userId })
      .from(s.academyMembers)
      .where(and(eq(s.academyMembers.academyId, a.id), eq(s.academyMembers.role, "owner")));
    await notify(db, "membership_request", userId, owners.map((o) => o.id), a.id);
  }
  return c.body(null, 204);
});

/** The people who run the academy. The owner also sees who asked to join. */
academiesRoutes.get("/academies/:id/staff", async (c) => {
  const { a, m } = await requireStaff(c, c.req.param("id"));
  const rows = await c
    .get("db")
    .select({
      id: s.profiles.userId,
      name: s.profiles.name,
      avatarUrl: s.profiles.avatarUrl,
      belt: s.profiles.belt,
      stripes: s.profiles.stripes,
      role: s.academyMembers.role,
      status: s.academyMembers.status,
    })
    .from(s.academyMembers)
    .innerJoin(s.profiles, eq(s.profiles.userId, s.academyMembers.userId))
    .where(
      and(
        eq(s.academyMembers.academyId, a.id),
        inArray(s.academyMembers.role, ["owner", "coach"]),
        isActiveOwner(m) ? undefined : eq(s.academyMembers.status, "active"),
      ),
    )
    .orderBy(sql`case ${s.academyMembers.role} when 'owner' then 0 else 1 end`, s.profiles.name);
  return c.json(rows);
});

/** The owner accepts a request: the person becomes a coach. Ownership never changes here (an admin transfers it). */
academiesRoutes.put("/academies/:id/staff/:userId", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const target = await membership(db, a.id, c.req.param("userId"));
  if (!target) fail(404, "memberNotFound");
  if (target.status === "pending") {
    await db
      .update(s.academyMembers)
      .set({ status: "active" })
      .where(and(eq(s.academyMembers.academyId, a.id), eq(s.academyMembers.userId, target.userId)));
    await notify(db, "membership_approved", viewer(c), [target.userId], a.id);
  }
  return c.body(null, 204);
});

/** A coach leaves, or the owner removes them (or declines a request), and they are told. The owner stays. */
academiesRoutes.delete("/academies/:id/staff/:userId", async (c) => {
  const userId = viewer(c);
  const db = c.get("db");
  const a = await findAcademy(c, c.req.param("id"));
  const targetId = c.req.param("userId");
  const target = await membership(db, a.id, targetId);
  if (!target) fail(404, "memberNotFound");
  if (target.role === "owner") fail(403, "ownerCannotLeave");
  if (targetId !== userId && !isActiveOwner(await membership(db, a.id, userId))) fail(403, "noPermission");
  await db.delete(s.academyMembers).where(and(eq(s.academyMembers.academyId, a.id), eq(s.academyMembers.userId, targetId)));
  if (targetId !== userId) await notify(db, target.status === "pending" ? "membership_rejected" : "membership_removed", userId, [targetId], a.id);
  return c.body(null, 204);
});
