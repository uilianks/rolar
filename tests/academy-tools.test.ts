import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as s from "../server/db/schema";
import { billingStatus } from "../server/routes/billing";
import { addMonths, owedCents, whatsappLink } from "../src/shared/domain";
import { testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;
let owner: { cookie: string; id: string };
let coach: { cookie: string; id: string };
let outsider: { cookie: string; id: string };
let academyId: string;
let base: string;
/** Students on record: Ana and Rui here, one more at a rival academy. */
let ana: string;
let rui: string;
let stranger: string;

const lastMonday = () => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
const addStudent = async (academy: string, cookie: string, name: string) =>
  (await api.call("POST", `/academies/${academy}/students`, { cookie, json: { name, belt: "white", stripes: 0 } })).data.id as string;

beforeAll(async () => {
  api = await testApi();
  owner = await api.user("dono_tools");
  coach = await api.user("coach_tools");
  outsider = await api.user("fora_tools");
  academyId = (await api.approvedAcademy(owner.cookie, { name: "Academia Ferramentas", instagram: "ferramentas" })).id;
  base = `/academies/${academyId}`;
  await api.call("POST", `${base}/join`, { cookie: coach.cookie });
  await api.call("PUT", `${base}/staff/${coach.id}`, { cookie: owner.cookie });
  ana = await addStudent(academyId, coach.cookie, "Ana Lima");
  rui = await addStudent(academyId, coach.cookie, "Rui Paz");
  const rival = await api.user("rival_tools");
  const other = await api.approvedAcademy(rival.cookie, { name: "Academia Rival", instagram: "rivaltools" });
  stranger = await addStudent(other.id, rival.cookie, "De Fora");
});
afterAll(() => api.close());

describe("billing status", () => {
  const plan = { id: "p", name: "Mensal", priceCents: 4500, periodMonths: 1 };
  it("is paid, due or late around the due day", () => {
    expect(billingStatus(null, [], "2026-10-15", 8).status).toBe("no_plan");
    expect(billingStatus({ ...plan, priceCents: 0 }, [], "2026-10-15", 8).status).toBe("exempt");
    expect(billingStatus(plan, [{ coversFrom: "2026-10", months: 1 }], "2026-10-15", 8)).toMatchObject({ status: "paid", paidThrough: "2026-10" });
    expect(billingStatus(plan, [{ coversFrom: "2026-09", months: 1 }], "2026-10-05", 8)).toMatchObject({ status: "due", lateMonths: 0 });
    expect(billingStatus(plan, [{ coversFrom: "2026-09", months: 1 }], "2026-10-09", 8)).toMatchObject({ status: "late", lateMonths: 1 });
    expect(billingStatus(plan, [{ coversFrom: "2026-07", months: 1 }], "2026-10-05", 8)).toMatchObject({ status: "late", lateMonths: 2 });
    // A quarterly payment covers three months, across the new year.
    expect(billingStatus(plan, [{ coversFrom: "2026-12", months: 3 }], "2027-02-20", 8)).toMatchObject({ status: "paid", paidThrough: "2027-02" });
    // Paid in advance.
    expect(billingStatus(plan, [{ coversFrom: "2026-11", months: 1 }], "2026-10-20", 8).status).toBe("paid");
  });

  it("names the months in open and what settles them, for a reminder", () => {
    // This month is in open before it is late; nothing is, once it is paid or there is nothing to pay.
    expect(billingStatus(plan, [{ coversFrom: "2026-09", months: 1 }], "2026-10-05", 8).owed).toEqual(["2026-10"]);
    expect(billingStatus(plan, [{ coversFrom: "2026-07", months: 1 }], "2026-10-05", 8).owed).toEqual(["2026-08", "2026-09", "2026-10"]);
    expect(billingStatus(plan, [], "2026-10-09", 8).owed).toEqual(["2026-10"]);
    for (const clear of [billingStatus(plan, [{ coversFrom: "2026-10", months: 1 }], "2026-10-15", 8), billingStatus({ ...plan, priceCents: 0 }, [], "2026-10-15", 8), billingStatus(null, [], "2026-10-15", 8)])
      expect(clear.owed).toEqual([]);
    // A monthly plan is paid by the month; a quarterly one, a whole quarter at a time.
    expect(owedCents(plan, 3)).toBe(13500);
    const quarterly = { priceCents: 12000, periodMonths: 3 };
    expect([1, 3, 4].map((months) => owedCents(quarterly, months))).toEqual([12000, 12000, 24000]);
  });

  it("opens WhatsApp on the number only when it carries its country code", () => {
    expect(whatsappLink("+351 912 345-678", "Olá! 45,00 € & tal")).toBe("https://wa.me/351912345678?text=Ol%C3%A1!%2045%2C00%20%E2%82%AC%20%26%20tal");
    // Without it the number could be anyone's in another country: WhatsApp asks whom to send it to.
    expect(whatsappLink("912 345 678", "Olá")).toBe("https://wa.me/?text=Ol%C3%A1");
    expect(whatsappLink(null, "Olá")).toBe("https://wa.me/?text=Ol%C3%A1");
  });
});

describe("billing", () => {
  it("is kept and seen by the owner only", async () => {
    const monthly = { name: "Mensal", priceCents: 4500, periodMonths: 1 };
    expect((await api.call("POST", `${base}/plans`, { cookie: coach.cookie, json: monthly })).status).toBe(403);
    const plan = await api.call("POST", `${base}/plans`, { cookie: owner.cookie, json: monthly });
    expect(plan.status).toBe(201);
    expect((await api.call("PATCH", `${base}/students/${ana}/plan`, { cookie: coach.cookie, json: { planId: plan.data.id } })).status).toBe(403);
    expect((await api.call("PATCH", `${base}/students/${ana}/plan`, { cookie: owner.cookie, json: { planId: "de-outra-academia" } })).status).toBe(400);
    expect((await api.call("PATCH", `${base}/students/${stranger}/plan`, { cookie: owner.cookie, json: { planId: plan.data.id } })).status).toBe(404);
    expect((await api.call("PATCH", `${base}/students/${ana}/plan`, { cookie: owner.cookie, json: { planId: plan.data.id } })).status).toBe(204);

    for (const who of [coach, outsider]) {
      expect((await api.call("GET", `${base}/billing`, { cookie: who.cookie })).status).toBe(403);
      expect((await api.call("GET", `${base}/students/${ana}/payments`, { cookie: who.cookie })).status).toBe(403);
      expect((await api.call("GET", `${base}/payments.csv`, { cookie: who.cookie })).status).toBe(403);
    }
    const month = new Date().toISOString().slice(0, 7);
    const row = async (id: string) => (await api.call("GET", `${base}/billing`, { cookie: owner.cookie })).data.students.find((x: { id: string }) => x.id === id);
    expect((await row(ana)).plan.name).toBe("Mensal");
    expect(["due", "late"]).toContain((await row(ana)).status);
    expect(await row(rui)).toMatchObject({ plan: null, status: "no_plan" });

    const payment = { amountCents: 4500, method: "mbway", paidOn: `${month}-03`, coversFrom: month, months: 1 };
    const pay = await api.call("POST", `${base}/payments`, { cookie: owner.cookie, json: { ...payment, studentId: ana, note: "pago na receção" } });
    expect(pay.status).toBe(201);
    expect((await api.call("POST", `${base}/payments`, { cookie: coach.cookie, json: { ...payment, studentId: ana } })).status).toBe(403);
    expect((await api.call("POST", `${base}/payments`, { cookie: owner.cookie, json: { ...payment, studentId: stranger } })).status).toBe(404);
    expect(await row(ana)).toMatchObject({ status: "paid", paidThrough: month, lastPayment: { amountCents: 4500 } });
    expect((await api.call("GET", `${base}/students/${ana}/payments`, { cookie: owner.cookie })).data).toEqual([expect.objectContaining({ id: pay.data.id, note: "pago na receção" })]);

    const csv = await api.call("GET", `${base}/payments.csv?month=${month}`, { cookie: owner.cookie });
    expect(csv.headers.get("content-type")).toContain("text/csv");
    expect(csv.data).toContain("Ana Lima;Mensal;");
    expect(csv.data).toContain("45,00;MB Way;pago na receção");
    // A note that looks like a formula is exported as text, so the spreadsheet does not run it.
    const trap = await api.call("POST", `${base}/payments`, { cookie: owner.cookie, json: { ...payment, studentId: ana, amountCents: 100, method: "cash", note: '=HYPERLINK("http://evil.example";"clique")' } });
    const again = await api.call("GET", `${base}/payments.csv?month=${month}`, { cookie: owner.cookie });
    expect(again.data).toContain(`;"'=HYPERLINK(""http://evil.example"";""clique"")"`);
    expect((await api.call("DELETE", `${base}/payments/${trap.data.id}`, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("DELETE", `${base}/payments/${trap.data.id}`, { cookie: owner.cookie })).status).toBe(204);

    // Someone who left is off the overview, but their payments stay.
    await api.call("PUT", `${base}/students/${ana}`, { cookie: owner.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0, active: false } });
    expect(await row(ana)).toBeUndefined();
    expect((await api.call("GET", `${base}/students/${ana}/payments`, { cookie: owner.cookie })).data).toHaveLength(1);
    await api.call("PUT", `${base}/students/${ana}`, { cookie: owner.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0, active: true } });
    // Editing the record does not touch the plan.
    expect((await row(ana)).plan.name).toBe("Mensal");

    // An archived plan leaves its students without one; what they paid stays.
    expect((await api.call("DELETE", `${base}/plans/${plan.data.id}`, { cookie: owner.cookie })).status).toBe(204);
    expect(await row(ana)).toMatchObject({ plan: null, status: "no_plan", lastPayment: { amountCents: 4500 } });
  });
});

describe("finance", () => {
  it("shows the owner alone what came in, what went out and who came and went, month by month", async () => {
    const month = new Date().toISOString().slice(0, 7);
    const rent = { description: "Aluguel", category: "rent", amountCents: 30000, spentOn: `${addMonths(month, -2)}-05`, monthly: true };
    for (const who of [coach, outsider]) {
      expect((await api.call("GET", `${base}/finance`, { cookie: who.cookie })).status).toBe(403);
      expect((await api.call("POST", `${base}/expenses`, { cookie: who.cookie, json: rent })).status).toBe(403);
    }
    type Month = { month: string; revenueCents: number; expenseCents: number; students: number; left: number; byPlan: unknown; byCategory: unknown };
    const finance = async () => (await api.call("GET", `${base}/finance`, { cookie: owner.cookie })).data as { months: Month[]; expected: { monthlyCents: number; paying: number }; expenses: { id: string }[] };
    const before = await finance();
    expect(before.months).toHaveLength(12);
    expect(before.months.at(-1)).toMatchObject({ month, expenseCents: 0, students: 2 });

    // Money in: a quarterly plan paid today counts whole in this month, and a third of it in what a month should bring.
    const plan = await api.call("POST", `${base}/plans`, { cookie: owner.cookie, json: { name: "Trimestral", priceCents: 12000, periodMonths: 3 } });
    await api.call("PATCH", `${base}/students/${rui}/plan`, { cookie: owner.cookie, json: { planId: plan.data.id } });
    await api.call("POST", `${base}/payments`, { cookie: owner.cookie, json: { studentId: rui, amountCents: 12000, method: "transfer", paidOn: `${month}-02`, coversFrom: month, months: 3 } });

    // Money out: a fixed cost counts every month from its first; a one-off one, in its own month.
    for (const bad of [{ amountCents: 0 }, { description: "A" }, { category: "festa" }, { endsOn: addMonths(month, -3) }])
      expect((await api.call("POST", `${base}/expenses`, { cookie: owner.cookie, json: { ...rent, ...bad } })).status).toBe(400);
    const fixed = await api.call("POST", `${base}/expenses`, { cookie: owner.cookie, json: rent });
    expect(fixed.status).toBe(201);
    const mat = await api.call("POST", `${base}/expenses`, { cookie: owner.cookie, json: { description: "Tatame", category: "equipment", amountCents: 5000, spentOn: `${addMonths(month, -1)}-10` } });
    expect(mat.data).toMatchObject({ monthly: false, endsOn: null });

    const now = await finance();
    expect(now.months.at(-1)!.revenueCents - before.months.at(-1)!.revenueCents).toBe(12000);
    expect(now.months.at(-1)!.byPlan).toContainEqual({ name: "Trimestral", cents: 12000 });
    expect(now.expected).toEqual({ monthlyCents: before.expected.monthlyCents + 4000, paying: before.expected.paying + 1 });
    expect(now.months.slice(-4).map((m) => m.expenseCents)).toEqual([0, 30000, 35000, 30000]);
    expect(now.months.at(-2)!.byCategory).toEqual([{ name: "rent", cents: 30000 }, { name: "equipment", cents: 5000 }]);
    expect(now.expenses).toHaveLength(2);

    // A fixed cost that ended last month no longer counts in this one.
    expect((await api.call("PUT", `${base}/expenses/nenhum`, { cookie: owner.cookie, json: rent })).status).toBe(404);
    expect((await api.call("PUT", `${base}/expenses/${fixed.data.id}`, { cookie: coach.cookie, json: rent })).status).toBe(403);
    const ended = await api.call("PUT", `${base}/expenses/${fixed.data.id}`, { cookie: owner.cookie, json: { ...rent, endsOn: addMonths(month, -1) } });
    expect(ended.data.endsOn).toBe(addMonths(month, -1));
    expect((await finance()).months.slice(-3).map((m) => m.expenseCents)).toEqual([30000, 35000, 0]);
    expect((await api.call("DELETE", `${base}/expenses/${mat.data.id}`, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("DELETE", `${base}/expenses/${mat.data.id}`, { cookie: owner.cookie })).status).toBe(204);
    expect((await finance()).months.slice(-3).map((m) => m.expenseCents)).toEqual([30000, 30000, 0]);

    // Growth: who is marked inactive left today, and is back on the count when marked active again.
    const record = { name: "Rui Paz", belt: "white", stripes: 0 };
    await api.call("PUT", `${base}/students/${rui}`, { cookie: owner.cookie, json: { ...record, active: false } });
    expect((await finance()).months.at(-1)).toMatchObject({ students: 1, left: 1 });
    await api.call("PUT", `${base}/students/${rui}`, { cookie: owner.cookie, json: { ...record, active: true } });
    expect((await finance()).months.at(-1)).toMatchObject({ students: 2, left: 0 });
    // Someone counts from the day the record says they started, not from the day the record was made.
    expect((await finance()).months.slice(-3).map((m) => m.students)).toEqual([0, 0, 2]);
    await api.call("PUT", `${base}/students/${rui}`, { cookie: owner.cookie, json: { ...record, joinedOn: `${addMonths(month, -2)}-10` } });
    expect((await finance()).months.slice(-3).map((m) => m.students)).toEqual([1, 1, 2]);
  });
});

describe("calendar and competitions", () => {
  it("lists who goes to an event, records results and cancels a class date", async () => {
    const next = new Date(Date.now() + 10 * 86_400_000).toISOString();
    const comp = { kind: "competition", title: "Lisbon Open", startsAt: next, location: "Lisboa", url: "https://smoothcomp.com/en/event/1", signupUntil: next.slice(0, 10) };
    expect((await api.call("POST", `${base}/events`, { cookie: outsider.cookie, json: comp })).status).toBe(403);
    const e = await api.call("POST", `${base}/events`, { cookie: coach.cookie, json: comp });
    expect(e.status).toBe(201);

    const going = `${base}/events/${e.data.id}/attendees`;
    expect((await api.call("PUT", `${going}/${ana}`, { cookie: outsider.cookie, json: {} })).status).toBe(403);
    expect((await api.call("PUT", `${going}/${stranger}`, { cookie: coach.cookie, json: {} })).status).toBe(404);
    expect((await api.call("PUT", `${going}/${ana}`, { cookie: coach.cookie, json: {} })).status).toBe(204);
    // Putting the student again changes the division; it does not list them twice.
    expect((await api.call("PUT", `${going}/${ana}`, { cookie: coach.cookie, json: { category: "Adulto · Branca · -76 kg" } })).status).toBe(204);
    await api.call("PUT", `${going}/${rui}`, { cookie: owner.cookie, json: {} });
    const detail = await api.call("GET", `${base}/events/${e.data.id}`, { cookie: owner.cookie });
    expect(detail.data).toMatchObject({
      going: 2,
      attendees: [
        { id: ana, name: "Ana Lima", category: "Adulto · Branca · -76 kg", result: null },
        { id: rui, name: "Rui Paz", category: null, result: null },
      ],
    });
    expect((await api.call("GET", `${base}/events/${e.data.id}`, { cookie: outsider.cookie })).status).toBe(403);
    expect((await api.call("DELETE", `${going}/${rui}`, { cookie: coach.cookie })).status).toBe(204);
    expect((await api.call("GET", `${base}/events`, { cookie: coach.cookie })).data).toEqual([expect.objectContaining({ title: "Lisbon Open", going: 1 })]);
    // Results only once the competition started.
    expect((await api.call("PUT", `${base}/events/${e.data.id}/results/${ana}`, { cookie: coach.cookie, json: { result: "gold" } })).status).toBe(409);

    // A past competition: staff record each athlete's result.
    const started = daysAgo(3);
    const past = await api.call("POST", `${base}/events`, { cookie: owner.cookie, json: { ...comp, title: "Porto Open", startsAt: started.toISOString(), signupUntil: "" } });
    const results = `${base}/events/${past.data.id}/results`;
    for (const id of [ana, rui]) await api.call("PUT", `${base}/events/${past.data.id}/attendees/${id}`, { cookie: coach.cookie, json: {} });
    expect((await api.call("PUT", `${results}/${ana}`, { cookie: outsider.cookie, json: { result: "gold" } })).status).toBe(403);
    expect((await api.call("PUT", `${results}/${ana}`, { cookie: coach.cookie, json: { result: "platinum" } })).status).toBe(400);
    expect((await api.call("PUT", `${results}/${ana}`, { cookie: coach.cookie, json: { result: "gold" } })).status).toBe(204);
    expect((await api.call("PUT", `${results}/${rui}`, { cookie: owner.cookie, json: { result: "silver" } })).status).toBe(204);
    // Only for who was on the list, and only at competitions.
    const caio = await addStudent(academyId, coach.cookie, "Caio Reis");
    expect((await api.call("PUT", `${results}/${caio}`, { cookie: coach.cookie, json: { result: "bronze" } })).status).toBe(404);
    const seminar = await api.call("POST", `${base}/events`, { cookie: coach.cookie, json: { kind: "seminar", title: "Seminário", startsAt: daysAgo(1).toISOString() } });
    await api.call("PUT", `${base}/events/${seminar.data.id}/attendees/${ana}`, { cookie: coach.cookie, json: {} });
    expect((await api.call("PUT", `${base}/events/${seminar.data.id}/results/${ana}`, { cookie: coach.cookie, json: { result: "gold" } })).status).toBe(400);

    const year = started.getUTCFullYear();
    expect((await api.call("GET", `${base}/medals?year=${year}`, { cookie: outsider.cookie })).status).toBe(403);
    const medals = await api.call("GET", `${base}/medals?year=${year}`, { cookie: coach.cookie });
    expect(medals.data.total).toEqual({ gold: 1, silver: 1, bronze: 0 });
    expect(medals.data.athletes[0]).toMatchObject({ id: ana, name: "Ana Lima", gold: 1 });

    // A cancelled class date shows on the calendar and is not a roll call to take.
    const k = await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: { weekday: 1, startTime: "00:00", durationMin: 90, title: "Gi", kind: "gi" } });
    await api.db.update(s.academyClasses).set({ createdAt: daysAgo(30) }).where(eq(s.academyClasses.id, k.data.id));
    const monday = lastMonday();
    const pending = async () => (await api.call("GET", `${base}/attendance/pending?tz=UTC`, { cookie: coach.cookie })).data.map((p: { date: string }) => p.date);
    expect(await pending()).toEqual([monday]);
    const occ = `${base}/classes/${k.data.id}/occurrences/${monday}`;
    expect((await api.call("PUT", occ, { cookie: outsider.cookie, json: { cancelled: true } })).status).toBe(403);
    expect((await api.call("PUT", occ, { cookie: coach.cookie, json: { cancelled: true, note: "Feriado" } })).status).toBe(200);
    expect(await pending()).toEqual([]);
    const from = daysAgo(20).toISOString().slice(0, 10);
    const to = daysAgo(-20).toISOString().slice(0, 10);
    expect((await api.call("GET", `${base}/calendar?from=${from}&to=${to}`, { cookie: outsider.cookie })).status).toBe(403);
    const cal = await api.call("GET", `${base}/calendar?from=${from}&to=${to}`, { cookie: coach.cookie });
    expect(cal.data.occurrences).toEqual([expect.objectContaining({ date: monday, cancelled: true, note: "Feriado" })]);
    expect(cal.data.events.map((x: { title: string }) => x.title)).toEqual(["Porto Open", "Seminário", "Lisbon Open"]);

    // Deleting an event takes its list with it.
    expect((await api.call("DELETE", `${base}/events/${past.data.id}`, { cookie: coach.cookie })).status).toBe(204);
    expect((await api.call("GET", `${base}/medals?year=${year}`, { cookie: coach.cookie })).data.total).toEqual({ gold: 0, silver: 0, bronze: 0 });
  });
});

describe("who comes and who stopped coming", () => {
  it("ranks this month's roll calls and lists active students away for too long", async () => {
    const [k1, k2] = await api.db
      .insert(s.academyClasses)
      .values([1, 2].map((weekday) => ({ academyId, weekday, startTime: "07:00", durationMin: 60, title: "No-gi", kind: "nogi" as const })))
      .returning({ id: s.academyClasses.id });
    const today = new Date().toISOString().slice(0, 10);
    const twentyDaysAgo = daysAgo(20).toISOString().slice(0, 10);
    // On record for four weeks, last seen 20 days ago: missing at 14 days, not yet at 30.
    const gone = await addStudent(academyId, coach.cookie, "Sumido Silva");
    // On record for as long and never came; and one who left, who is nobody's worry.
    const never = await addStudent(academyId, coach.cookie, "Nunca Veio");
    const left = await addStudent(academyId, coach.cookie, "Saiu Souza");
    await api.call("PUT", `${base}/students/${left}`, { cookie: coach.cookie, json: { name: "Saiu Souza", belt: "white", stripes: 0, active: false } });
    for (const id of [gone, never, left]) await api.db.update(s.students).set({ createdAt: daysAgo(28) }).where(eq(s.students.id, id));
    await api.db.insert(s.studentAttendance).values([
      { classId: k1.id, date: twentyDaysAgo, studentId: gone },
      { classId: k1.id, date: today, studentId: rui },
      { classId: k2.id, date: today, studentId: rui },
      { classId: k1.id, date: today, studentId: ana },
      { classId: k1.id, date: today, studentId: left },
    ]);

    expect((await api.call("GET", `${base}/inactive`, { cookie: outsider.cookie })).status).toBe(403);
    const inactive = await api.call("GET", `${base}/inactive?days=14`, { cookie: coach.cookie });
    // Ana and Rui came today; Caio (earlier test) is on record for less than 14 days.
    expect(inactive.data.students.map((x: { name: string; lastSeen: string | null }) => [x.name, x.lastSeen])).toEqual([
      ["Nunca Veio", null],
      ["Sumido Silva", twentyDaysAgo],
    ]);
    expect((await api.call("GET", `${base}/inactive?days=30`, { cookie: coach.cookie })).data.students).toEqual([]);

    expect((await api.call("GET", `${base}/ranking`, { cookie: outsider.cookie })).status).toBe(403);
    const ranking = await api.call("GET", `${base}/ranking`, { cookie: coach.cookie });
    const top = ranking.data.map((x: { name: string; classes: number }) => [x.name, x.classes]);
    expect(top.slice(0, 2)).toEqual([["Rui Paz", 2], ["Ana Lima", 1]]);
    expect(top.map(([name]: [string]) => name)).not.toContain("Saiu Souza");
  });
});

describe("notifications", () => {
  it("shows only the kinds the app still sends", async () => {
    const unread = async () => (await api.call("GET", "/me", { cookie: coach.cookie })).data.unreadNotifications as number;
    const before = await unread();
    // Rows from when the app had a feed and student accounts.
    await api.db.insert(s.notifications).values(["oss", "payment_reminder", "attendance_confirmed"].map((type) => ({ userId: coach.id, actorId: owner.id, type, targetId: "x" })));
    expect(await unread()).toBe(before);
    const list = await api.call("GET", "/me/notifications", { cookie: coach.cookie });
    expect(list.data.map((n: { type: string }) => n.type)).toEqual(["membership_approved"]);
  });
});
