import { and, asc, desc, eq, gte, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { addMonths, type BillingStatus, type Freeze, freezeInput, frozenIn, monthlyCents, paymentInput, planInput } from "../../src/shared/domain";
import type { Db } from "../db/client";
import * as s from "../db/schema";
import { type AppEnv, body, fail, t, viewer } from "../http";
import { requireOwner } from "./academies";
import { findStudent } from "./students";

/**
 * Membership fees, as records kept by the owner: plans, which student is on which plan, payments received,
 * who is late, memberships on hold and who pays for whom in a family. The app never charges anyone. Coaches
 * do not see any of it.
 */
export const billingRoutes = new Hono<AppEnv>();

type Plan = { id: string; name: string; priceCents: number; periodMonths: number };

/**
 * Where a student stands this month. Months are "YYYY-MM"; a month is covered by any payment whose range
 * includes it. Unpaid months before this one are late; this month becomes late after the due day. `owed`
 * lists the months in open, this one included even before it is late: what a reminder asks for. A month
 * the membership is on hold for is never owed; with this month on hold and nothing in open, it is "frozen".
 */
// shortcut: a record keeps one hold. A student put on hold twice with no payment in between is asked for the months of the first; give holds their own table if that happens.
export function billingStatus(plan: Plan | null, payments: { coversFrom: string; months: number }[], today: string, dueDay: number, freeze: Freeze = { frozenFrom: null, frozenUntil: null }) {
  if (!plan) return { status: "no_plan" as BillingStatus, paidThrough: null, lateMonths: 0, owed: [] };
  const covered = new Set(payments.flatMap((p) => Array.from({ length: p.months }, (_, i) => addMonths(p.coversFrom, i))));
  const paidThrough = [...covered].sort().at(-1) ?? null;
  if (plan.priceCents === 0) return { status: "exempt" as BillingStatus, paidThrough, lateMonths: 0, owed: [] };
  const current = today.slice(0, 7);
  if (covered.has(current) || (paidThrough && paidThrough > current)) return { status: "paid" as BillingStatus, paidThrough, lateMonths: 0, owed: [] };
  // Owed: from the month after the last one paid (or this month, if nothing was ever recorded) to now.
  const owed: string[] = [];
  for (let m = paidThrough ? addMonths(paidThrough, 1) : current; m <= current; m = addMonths(m, 1)) if (!frozenIn(freeze, m)) owed.push(m);
  if (!owed.length) return { status: "frozen" as BillingStatus, paidThrough, lateMonths: 0, owed };
  const lateMonths = owed.filter((m) => m < current || Number(today.slice(8, 10)) > dueDay).length;
  return { status: (lateMonths ? "late" : "due") as BillingStatus, paidThrough, lateMonths, owed };
}

const planColumns = { id: s.membershipPlans.id, name: s.membershipPlans.name, priceCents: s.membershipPlans.priceCents, periodMonths: s.membershipPlans.periodMonths };

async function plansOf(db: Db, academyId: string) {
  return db.select(planColumns).from(s.membershipPlans).where(and(eq(s.membershipPlans.academyId, academyId), isNull(s.membershipPlans.archivedAt))).orderBy(asc(s.membershipPlans.priceCents));
}

async function paymentsOf(db: Db, academyId: string, studentId?: string) {
  return db
    .select({
      id: s.studentPayments.id,
      studentId: s.studentPayments.studentId,
      planId: s.studentPayments.planId,
      amountCents: s.studentPayments.amountCents,
      method: s.studentPayments.method,
      paidOn: s.studentPayments.paidOn,
      coversFrom: s.studentPayments.coversFrom,
      months: s.studentPayments.months,
      note: s.studentPayments.note,
      createdAt: s.studentPayments.createdAt,
    })
    .from(s.studentPayments)
    .where(and(eq(s.studentPayments.academyId, academyId), studentId ? eq(s.studentPayments.studentId, studentId) : undefined))
    .orderBy(desc(s.studentPayments.paidOn), desc(s.studentPayments.createdAt));
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * One student's fees: the plan they are on, where they stand this month, what they paid and, in a family,
 * who pays for them. What a student reads about themself (routes/me.ts) and what the tablet's notice goes by.
 */
export async function standingOf(db: Db, st: { id: string; academyId: string; planId: string | null; payerId: string | null } & Freeze) {
  const [{ dueDay }] = await db.select({ dueDay: s.academies.billingDueDay }).from(s.academies).where(eq(s.academies.id, st.academyId));
  const [plan = null] = st.planId ? await db.select(planColumns).from(s.membershipPlans).where(and(eq(s.membershipPlans.id, st.planId), isNull(s.membershipPlans.archivedAt))) : [];
  const payments = await paymentsOf(db, st.academyId, st.id);
  const [payer] = st.payerId ? await db.select({ name: s.students.name }).from(s.students).where(eq(s.students.id, st.payerId)) : [];
  return { plan, ...billingStatus(plan, payments, today(), dueDay, st), payments, paidBy: payer?.name ?? null };
}

billingRoutes.get("/academies/:id/plans", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  return c.json(await plansOf(c.get("db"), a.id));
});

billingRoutes.post("/academies/:id/plans", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const input = await body(c, planInput);
  const [p] = await c.get("db").insert(s.membershipPlans).values({ ...input, academyId: a.id }).returning(planColumns);
  return c.json(p, 201);
});

billingRoutes.put("/academies/:id/plans/:planId", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const input = await body(c, planInput);
  const [p] = await c
    .get("db")
    .update(s.membershipPlans)
    .set(input)
    .where(and(eq(s.membershipPlans.id, c.req.param("planId")), eq(s.membershipPlans.academyId, a.id)))
    .returning(planColumns);
  if (!p) fail(404, "planNotFound");
  return c.json(p);
});

/** Archived so past payments keep their plan; students on it go back to "no plan". */
billingRoutes.delete("/academies/:id/plans/:planId", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const planId = c.req.param("planId");
  await db.update(s.membershipPlans).set({ archivedAt: new Date() }).where(and(eq(s.membershipPlans.id, planId), eq(s.membershipPlans.academyId, a.id)));
  await db.update(s.students).set({ planId: null }).where(and(eq(s.students.academyId, a.id), eq(s.students.planId, planId)));
  return c.body(null, 204);
});

/** The day fees are due, and whether the students' tablet tells a student who typed their own code that a fee is late. */
billingRoutes.patch("/academies/:id/billing/settings", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const input = await body(c, z.object({ billingDueDay: z.number().int().min(1).max(28).optional(), kioskFeeNotice: z.boolean().optional() }));
  if (input.billingDueDay === undefined && input.kioskFeeNotice === undefined) fail(400, "invalidRequest");
  const [saved] = await c
    .get("db")
    .update(s.academies)
    .set(input)
    .where(eq(s.academies.id, a.id))
    .returning({ billingDueDay: s.academies.billingDueDay, kioskFeeNotice: s.academies.kioskFeeNotice });
  return c.json(saved);
});

/**
 * Every active student with plan and status, and the month's money in three figures: what came in (paid
 * this month, whoever paid), what is still to come before the due day, and what is late. The owner's overview.
 */
billingRoutes.get("/academies/:id/billing", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const [{ billingDueDay, kioskFeeNotice }] = await db
    .select({ billingDueDay: s.academies.billingDueDay, kioskFeeNotice: s.academies.kioskFeeNotice })
    .from(s.academies)
    .where(eq(s.academies.id, a.id));
  const plans = await plansOf(db, a.id);
  const students = await db
    .select({
      id: s.students.id,
      name: s.students.name,
      belt: s.students.belt,
      stripes: s.students.stripes,
      phone: s.students.phone,
      planId: s.students.planId,
      frozenFrom: s.students.frozenFrom,
      frozenUntil: s.students.frozenUntil,
      payerId: s.students.payerId,
    })
    .from(s.students)
    .where(and(eq(s.students.academyId, a.id), eq(s.students.active, true)))
    .orderBy(asc(s.students.name));
  const payments = await paymentsOf(db, a.id);
  const day = today();
  const rows = students.map((st) => {
    const plan = plans.find((p) => p.id === st.planId) ?? null;
    const own = payments.filter((p) => p.studentId === st.id);
    return { ...st, plan, lastPayment: own[0] ?? null, ...billingStatus(plan, own, day, billingDueDay, st) };
  });
  const sum = (cents: number[]) => cents.reduce((total, n) => total + n, 0);
  return c.json({
    billingDueDay,
    kioskFeeNotice,
    plans,
    students: rows,
    month: {
      receivedCents: sum(payments.filter((p) => p.paidOn.slice(0, 7) === day.slice(0, 7)).map((p) => p.amountCents)),
      dueCents: sum(rows.map((m) => (m.owed.length - m.lateMonths) * monthlyCents(m.plan))),
      lateCents: sum(rows.map((m) => m.lateMonths * monthlyCents(m.plan))),
    },
  });
});

billingRoutes.patch("/academies/:id/students/:studentId/plan", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const { planId } = await body(c, z.object({ planId: z.string().nullable() }));
  if (planId && !(await plansOf(db, a.id)).some((p) => p.id === planId)) fail(400, "invalidPlan");
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  await db.update(s.students).set({ planId }).where(eq(s.students.id, st.id));
  return c.body(null, 204);
});

/** Puts the membership on hold for some months: they are not charged, and the student is not "missing" meanwhile. */
billingRoutes.put("/academies/:id/students/:studentId/freeze", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const { from, until } = await body(c, freezeInput);
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  await c.get("db").update(s.students).set({ frozenFrom: from, frozenUntil: until }).where(eq(s.students.id, st.id));
  return c.body(null, 204);
});

/** Ends the hold: this month counts again. The months it lasted stay not charged; a hold that had not started yet is dropped. */
billingRoutes.delete("/academies/:id/students/:studentId/freeze", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  const month = today().slice(0, 7);
  const lasted = !!st.frozenFrom && st.frozenFrom < month;
  await c
    .get("db")
    .update(s.students)
    .set(lasted ? { frozenUntil: addMonths(month, -1) } : { frozenFrom: null, frozenUntil: null })
    .where(eq(s.students.id, st.id));
  return c.body(null, 204);
});

/**
 * Who pays a student's fees, in a family: another student of the academy (a parent who trains, the eldest
 * of the siblings), or nobody else. One level only: whoever pays for others is not paid for by someone.
 */
billingRoutes.patch("/academies/:id/students/:studentId/payer", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const { payerId } = await body(c, z.object({ payerId: z.string().nullable() }));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  if (payerId) {
    const [payer] = await db.select({ payerId: s.students.payerId }).from(s.students).where(and(eq(s.students.id, payerId), eq(s.students.academyId, a.id)));
    if (!payer) fail(404, "studentNotFound");
    const [paysForOthers] = await db.select({ id: s.students.id }).from(s.students).where(eq(s.students.payerId, st.id)).limit(1);
    if (payerId === st.id || payer.payerId || paysForOthers) fail(400, "invalidPayer");
  }
  await db.update(s.students).set({ payerId }).where(eq(s.students.id, st.id));
  return c.body(null, 204);
});

billingRoutes.get("/academies/:id/students/:studentId/payments", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const st = await findStudent(c, a.id, c.req.param("studentId"));
  return c.json(await paymentsOf(c.get("db"), a.id, st.id));
});

/** Records a payment received, under the plan the student is on now. */
billingRoutes.post("/academies/:id/payments", async (c) => {
  const ownerId = viewer(c);
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const input = await body(c, paymentInput);
  const st = await findStudent(c, a.id, input.studentId);
  const [{ planId }] = await db.select({ planId: s.students.planId }).from(s.students).where(eq(s.students.id, st.id));
  const [p] = await db
    .insert(s.studentPayments)
    .values({ ...input, academyId: a.id, planId, recordedBy: ownerId })
    .returning({ id: s.studentPayments.id });
  return c.json(p, 201);
});

/** Undo a payment recorded by mistake. */
billingRoutes.delete("/academies/:id/payments/:paymentId", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  await c.get("db").delete(s.studentPayments).where(and(eq(s.studentPayments.id, c.req.param("paymentId")), eq(s.studentPayments.academyId, a.id)));
  return c.body(null, 204);
});

/** Payments received in a month (by payment date), for the accountant. */
billingRoutes.get("/academies/:id/payments.csv", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const month = z.string().regex(/^\d{4}-\d{2}$/).catch(today().slice(0, 7)).parse(c.req.query("month"));
  const rows = await c
    .get("db")
    .select({
      paidOn: s.studentPayments.paidOn,
      name: s.students.name,
      plan: s.membershipPlans.name,
      coversFrom: s.studentPayments.coversFrom,
      months: s.studentPayments.months,
      amountCents: s.studentPayments.amountCents,
      method: s.studentPayments.method,
      note: s.studentPayments.note,
    })
    .from(s.studentPayments)
    .innerJoin(s.students, eq(s.students.id, s.studentPayments.studentId))
    .leftJoin(s.membershipPlans, eq(s.membershipPlans.id, s.studentPayments.planId))
    .where(and(eq(s.studentPayments.academyId, a.id), gte(s.studentPayments.paidOn, `${month}-01`), lte(s.studentPayments.paidOn, `${month}-31`)))
    .orderBy(asc(s.studentPayments.paidOn), asc(s.students.name));
  const cell = (v: string | number | null) => {
    // A leading apostrophe makes a spreadsheet show text that starts like a formula instead of running it.
    const t = String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&");
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  // Semicolons and decimal commas: what Excel expects in Portugal, whatever the language.
  const m = t(c);
  const lines = [
    m.paymentsCsv.header,
    ...rows.map((r) => [r.paidOn, r.name, r.plan, r.coversFrom, r.months, (r.amountCents / 100).toFixed(2).replace(".", ","), m.paymentMethod[r.method], r.note]),
  ].map((l) => l.map(cell).join(";"));
  // The byte-order mark makes Excel read the file as UTF-8.
  return c.body(`\uFEFF${lines.join("\r\n")}\r\n`, 200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${m.paymentsCsv.filename(month)}"`,
  });
});
