import { and, asc, desc, eq, gte, isNull, lte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";

import { addMonths, type BillingStatus, paymentInput, planInput } from "../../src/shared/domain";
import type { Db } from "../db/client";
import * as s from "../db/schema";
import { type AppEnv, body, fail, t, viewer } from "../http";
import { requireOwner } from "./academies";
import { findStudent } from "./students";

/**
 * Membership fees, as records kept by the owner: plans, which student is on which plan, payments received
 * and who is late. The app never charges anyone. Coaches do not see any of it.
 */
export const billingRoutes = new Hono<AppEnv>();

type Plan = { id: string; name: string; priceCents: number; periodMonths: number };

/**
 * Where a student stands this month. Months are "YYYY-MM"; a month is covered by any payment whose range
 * includes it. Unpaid months before this one are late; this month becomes late after the due day. `owed`
 * lists the months in open, this one included even before it is late: what a reminder asks for.
 */
export function billingStatus(plan: Plan | null, payments: { coversFrom: string; months: number }[], today: string, dueDay: number) {
  if (!plan) return { status: "no_plan" as BillingStatus, paidThrough: null, lateMonths: 0, owed: [] };
  const covered = new Set(payments.flatMap((p) => Array.from({ length: p.months }, (_, i) => addMonths(p.coversFrom, i))));
  const paidThrough = [...covered].sort().at(-1) ?? null;
  if (plan.priceCents === 0) return { status: "exempt" as BillingStatus, paidThrough, lateMonths: 0, owed: [] };
  const current = today.slice(0, 7);
  if (covered.has(current) || (paidThrough && paidThrough > current)) return { status: "paid" as BillingStatus, paidThrough, lateMonths: 0, owed: [] };
  // Owed: from the month after the last one paid (or this month, if nothing was ever recorded) to now.
  const owed: string[] = [];
  for (let m = paidThrough ? addMonths(paidThrough, 1) : current; m <= current; m = addMonths(m, 1)) owed.push(m);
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

billingRoutes.patch("/academies/:id/billing/settings", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const { billingDueDay } = await body(c, z.object({ billingDueDay: z.number().int().min(1).max(28) }));
  await c.get("db").update(s.academies).set({ billingDueDay }).where(eq(s.academies.id, a.id));
  return c.json({ billingDueDay });
});

/** Every active student with plan and status; the owner's overview. */
billingRoutes.get("/academies/:id/billing", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const [{ billingDueDay }] = await db.select({ billingDueDay: s.academies.billingDueDay }).from(s.academies).where(eq(s.academies.id, a.id));
  const plans = await plansOf(db, a.id);
  const students = await db
    .select({ id: s.students.id, name: s.students.name, belt: s.students.belt, stripes: s.students.stripes, phone: s.students.phone, planId: s.students.planId })
    .from(s.students)
    .where(and(eq(s.students.academyId, a.id), eq(s.students.active, true)))
    .orderBy(asc(s.students.name));
  const payments = await paymentsOf(db, a.id);
  const day = today();
  return c.json({
    billingDueDay,
    plans,
    students: students.map((st) => {
      const plan = plans.find((p) => p.id === st.planId) ?? null;
      const own = payments.filter((p) => p.studentId === st.id);
      return { ...st, plan, lastPayment: own[0] ?? null, ...billingStatus(plan, own, day, billingDueDay) };
    }),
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
