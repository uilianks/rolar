import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { Hono } from "hono";

import { addMonths, expenseCountsIn, expenseInput, frozenIn, monthlyCents as monthly, TRIAL_KEPT_DAYS } from "../../src/shared/domain";
import * as s from "../db/schema";
import { type AppEnv, body, fail, viewer } from "../http";
import { requireOwner } from "./academies";
import { billingStatus } from "./billing";
import { joinedDay } from "./students";
import { plusDays } from "./trials";

/**
 * The academy's money at a glance, for its owner: what came in (the payments recorded), what went out
 * (the expenses recorded here) and how the academy is growing. Records only, like the fees: the app
 * moves no money. Coaches see none of it.
 */
export const financeRoutes = new Hono<AppEnv>();

/** How far back the overview goes, this month included. */
const MONTHS = 12;

const expenseColumns = {
  id: s.academyExpenses.id,
  description: s.academyExpenses.description,
  category: s.academyExpenses.category,
  amountCents: s.academyExpenses.amountCents,
  spentOn: s.academyExpenses.spentOn,
  monthly: s.academyExpenses.monthly,
  endsOn: s.academyExpenses.endsOn,
};

/** Amounts added up under a name, largest first. */
function tally<T extends { amountCents: number }, K>(rows: T[], key: (row: T) => K) {
  const totals = new Map<K, number>();
  for (const r of rows) totals.set(key(r), (totals.get(key(r)) ?? 0) + r.amountCents);
  return [...totals].map(([name, cents]) => ({ name, cents })).sort((x, y) => y.cents - x.cents);
}
const total = (rows: { amountCents: number }[]) => rows.reduce((sum, r) => sum + r.amountCents, 0);

/**
 * The last twelve months, oldest first: money in by the day it was paid, money out by expenseCountsIn,
 * students on record at the end of each month and the roll calls taken. Then how things stand today:
 * what the plans should bring in a month and who is late, by the same rule as the fees page.
 */
financeRoutes.get("/academies/:id/finance", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const db = c.get("db");
  const today = new Date().toISOString().slice(0, 10);
  const months = Array.from({ length: MONTHS }, (_, i) => addMonths(today.slice(0, 7), i - MONTHS + 1));

  const [{ billingDueDay }] = await db.select({ billingDueDay: s.academies.billingDueDay }).from(s.academies).where(eq(s.academies.id, a.id));
  // Archived plans too: a payment keeps the name of the plan it was made under.
  const plans = await db
    .select({ id: s.membershipPlans.id, name: s.membershipPlans.name, priceCents: s.membershipPlans.priceCents, periodMonths: s.membershipPlans.periodMonths })
    .from(s.membershipPlans)
    .where(eq(s.membershipPlans.academyId, a.id));
  const students = await db
    .select({
      id: s.students.id,
      name: s.students.name,
      planId: s.students.planId,
      active: s.students.active,
      leftOn: s.students.leftOn,
      joinedOn: s.students.joinedOn,
      createdAt: s.students.createdAt,
      frozenFrom: s.students.frozenFrom,
      frozenUntil: s.students.frozenUntil,
    })
    .from(s.students)
    .where(eq(s.students.academyId, a.id));
  // Every payment, not only the year's: whether someone is late depends on all they ever paid.
  const payments = await db
    .select({
      studentId: s.studentPayments.studentId,
      planId: s.studentPayments.planId,
      amountCents: s.studentPayments.amountCents,
      method: s.studentPayments.method,
      paidOn: s.studentPayments.paidOn,
      coversFrom: s.studentPayments.coversFrom,
      months: s.studentPayments.months,
    })
    .from(s.studentPayments)
    .where(eq(s.studentPayments.academyId, a.id));
  const expenses = await db.select(expenseColumns).from(s.academyExpenses).where(eq(s.academyExpenses.academyId, a.id)).orderBy(desc(s.academyExpenses.spentOn), desc(s.academyExpenses.createdAt));
  const month = sql<string>`substr(${s.studentAttendance.date}, 1, 7)`;
  const attendance = await db
    .select({ month, presences: sql<number>`count(*)::int`, classes: sql<number>`count(distinct ${s.studentAttendance.classId} || ${s.studentAttendance.date})::int` })
    .from(s.studentAttendance)
    .innerJoin(s.students, eq(s.students.id, s.studentAttendance.studentId))
    .where(and(eq(s.students.academyId, a.id), gte(s.studentAttendance.date, `${months[0]}-01`)))
    .groupBy(month);

  const planOf = (id: string | null) => plans.find((p) => p.id === id) ?? null;
  // The day the record says they started, or the day the record was made.
  const perMonth = months.map((m) => {
    const end = `${m}-31`; // compares as text: no day of the month comes after it
    const paid = payments.filter((p) => p.paidOn.slice(0, 7) === m);
    const spent = expenses.filter((e) => expenseCountsIn(e, m));
    const seen = attendance.find((x) => x.month === m);
    return {
      month: m,
      revenueCents: total(paid),
      expenseCents: total(spent),
      payers: new Set(paid.map((p) => p.studentId)).size,
      students: students.filter((st) => joinedDay(st) <= end && (st.active || (st.leftOn ?? "") > end)).length,
      joined: students.filter((st) => joinedDay(st).slice(0, 7) === m).length,
      left: students.filter((st) => !st.active && st.leftOn?.slice(0, 7) === m).length,
      presences: seen?.presences ?? 0,
      classes: seen?.classes ?? 0,
      byPlan: tally(paid, (p) => planOf(p.planId)?.name ?? null),
      byMethod: tally(paid, (p) => p.method),
      byCategory: tally(spent, (e) => e.category),
    };
  });

  const enrolled = students.filter((st) => st.active).map((st) => ({ ...st, plan: planOf(st.planId) }));
  // A membership on hold this month brings nothing in.
  const paying = enrolled.filter((st) => monthly(st.plan) > 0 && !frozenIn(st, today.slice(0, 7)));
  const late = enrolled
    .map((st) => ({ id: st.id, name: st.name, lateMonths: billingStatus(st.plan, payments.filter((p) => p.studentId === st.id), today, billingDueDay, st).lateMonths, plan: st.plan }))
    .filter((st) => st.lateMonths > 0)
    .map(({ plan, ...st }) => ({ ...st, cents: st.lateMonths * monthly(plan) }))
    .sort((x, y) => y.cents - x.cents);

  // Trial classes that already happened, as far back as their requests are kept: how many came, how many joined.
  const [trials] = await db
    .select({
      asked: sql<number>`count(*)::int`,
      came: sql<number>`(count(*) filter (where ${s.trialRequests.status} in ('came', 'joined')))::int`,
      joined: sql<number>`(count(*) filter (where ${s.trialRequests.status} = 'joined'))::int`,
    })
    .from(s.trialRequests)
    .where(and(eq(s.trialRequests.academyId, a.id), gte(s.trialRequests.date, plusDays(today, -TRIAL_KEPT_DAYS)), lte(s.trialRequests.date, today)));

  return c.json({
    months: perMonth,
    trials: { ...trials, days: TRIAL_KEPT_DAYS },
    expected: { monthlyCents: paying.reduce((sum, st) => sum + monthly(st.plan), 0), paying: paying.length },
    late: { cents: late.reduce((sum, st) => sum + st.cents, 0), students: late },
    expenses,
  });
});

financeRoutes.post("/academies/:id/expenses", async (c) => {
  const ownerId = viewer(c);
  const { a } = await requireOwner(c, c.req.param("id"));
  const input = await body(c, expenseInput);
  const [e] = await c.get("db").insert(s.academyExpenses).values({ ...input, academyId: a.id, recordedBy: ownerId }).returning(expenseColumns);
  return c.json(e, 201);
});

/** A fixed cost is one record: changing its amount changes every month it counts in. To raise the rent from a month on, end this one and add another. */
financeRoutes.put("/academies/:id/expenses/:expenseId", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  const input = await body(c, expenseInput);
  const [e] = await c
    .get("db")
    .update(s.academyExpenses)
    .set(input)
    .where(and(eq(s.academyExpenses.id, c.req.param("expenseId")), eq(s.academyExpenses.academyId, a.id)))
    .returning(expenseColumns);
  if (!e) fail(404, "expenseNotFound");
  return c.json(e);
});

financeRoutes.delete("/academies/:id/expenses/:expenseId", async (c) => {
  const { a } = await requireOwner(c, c.req.param("id"));
  await c.get("db").delete(s.academyExpenses).where(and(eq(s.academyExpenses.id, c.req.param("expenseId")), eq(s.academyExpenses.academyId, a.id)));
  return c.body(null, 204);
});
