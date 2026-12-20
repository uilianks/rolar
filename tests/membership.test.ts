// What the next stripe or belt takes and how far each student is from it, the students' own check-in codes
// at the tablet, memberships on hold and families with one payer.
import { readFileSync } from "node:fs";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as s from "../server/db/schema";
import { billingStatus } from "../server/routes/billing";
import { addMonths, graduationRules, nextRank } from "../src/shared/domain";
import { testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;
beforeAll(async () => {
  api = await testApi();
});
afterAll(() => api.close());

const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
const weekday = ((new Date().getUTCDay() + 6) % 7) + 1;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

/** An academy with its owner, a coach, a class today and a monthly plan. */
async function academy(name: string) {
  const owner = await api.user(`dono_${name}`);
  const coach = await api.user(`coach_${name}`);
  const a = await api.approvedAcademy(owner.cookie, { name: `Academia ${name}`, instagram: name });
  const base = `/academies/${a.id}`;
  await api.call("POST", `${base}/join`, { cookie: coach.cookie });
  await api.call("PUT", `${base}/staff/${coach.id}`, { cookie: owner.cookie });
  const student = async (who: string, extra: object = {}) => (await api.call("POST", `${base}/students`, { cookie: coach.cookie, json: { name: who, belt: "white", stripes: 0, ...extra } })).data as { id: string; checkInCode: string };
  const k = await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: { weekday, startTime: "00:00", durationMin: 60, title: "Gi", kind: "gi" } });
  const plan = await api.call("POST", `${base}/plans`, { cookie: owner.cookie, json: { name: "Mensal", priceCents: 4500, periodMonths: 1 } });
  const onPlan = (id: string) => api.call("PATCH", `${base}/students/${id}/plan`, { cookie: owner.cookie, json: { planId: plan.data.id } });
  const fees = async (id: string) => (await api.call("GET", `${base}/billing`, { cookie: owner.cookie })).data.students.find((x: { id: string }) => x.id === id);
  return { id: a.id, base, owner, coach, student, classId: k.data.id as string, onPlan, fees };
}

describe("graduation rules", () => {
  it("has a default for every belt, and knows the step after each rank", () => {
    expect(graduationRules(null)).toMatchObject({ white: 40, blue: 60, purple: 70, brown: 80, black: 0, grey_white: 20, green_black: 20 });
    expect(graduationRules({ white: 25, blue: 0 })).toMatchObject({ white: 25, blue: 0, purple: 70 });

    expect(nextRank("white", 2)).toEqual({ belt: "white", stripes: 3 });
    expect(nextRank("white", 4)).toEqual({ belt: "blue", stripes: 0 });
    // A child on white goes to the kids' belts; the last of them is the coach's call.
    expect(nextRank("white", 4, true)).toEqual({ belt: "grey_white", stripes: 0 });
    expect(nextRank("grey", 4)).toEqual({ belt: "grey_black", stripes: 0 });
    expect(nextRank("green_black", 4)).toBeNull();
    expect(nextRank("brown", 4)).toEqual({ belt: "black", stripes: 0 });
    expect(nextRank("black", 5)).toEqual({ belt: "black", stripes: 6 });
    expect(nextRank("black", 6)).toBeNull();
  });

  it("counts a student's classes since the last graduation against what the belt asks for", async () => {
    const { base, owner, coach, student, classId } = await academy("graduacao");
    const outsider = await api.user("fora_graduacao");
    const ana = await student("Ana Lima");
    // Four classes: today and the three weeks before.
    await api.db.insert(s.studentAttendance).values([0, 7, 14, 21].map((n) => ({ classId, date: daysAgo(n), studentId: ana.id })));

    expect((await api.call("GET", `${base}/graduation`, { cookie: outsider.cookie })).status).toBe(403);
    const rules = (await api.call("GET", `${base}/graduation`, { cookie: coach.cookie })).data.rules;
    expect(rules).toMatchObject({ white: 40, black: 0 });
    const row = async () => (await api.call("GET", `${base}/students`, { cookie: coach.cookie })).data.find((x: { id: string }) => x.id === ana.id);
    expect(await row()).toMatchObject({ rankClasses: 4, rankNeeded: 40, lastSeen: today });

    // The staff set the rules, belt by belt; nobody else, and not with a belt missing or a number that is none.
    expect((await api.call("PUT", `${base}/graduation`, { cookie: outsider.cookie, json: { rules: { ...rules, white: 3 } } })).status).toBe(403);
    expect((await api.call("PUT", `${base}/graduation`, { cookie: coach.cookie, json: { rules: { white: 3 } } })).status).toBe(400);
    expect((await api.call("PUT", `${base}/graduation`, { cookie: coach.cookie, json: { rules: { ...rules, white: -1 } } })).status).toBe(400);
    expect((await api.call("PUT", `${base}/graduation`, { cookie: coach.cookie, json: { rules: { ...rules, white: 3 } } })).status).toBe(200);
    expect(await row()).toMatchObject({ rankClasses: 4, rankNeeded: 3 });
    const page = () => api.call("GET", `${base}/students/${ana.id}`, { cookie: owner.cookie });
    expect((await page()).data.rank).toEqual({ classes: 4, needed: 3, since: null });

    // A stripe ten days ago: only the classes after it count towards the next one.
    await api.call("POST", `${base}/students/${ana.id}/promotions`, { cookie: coach.cookie, json: { belt: "white", stripes: 1, promotedOn: daysAgo(10) } });
    expect((await page()).data.rank).toEqual({ classes: 2, needed: 3, since: daysAgo(10) });
    // A belt with no rule asks for nothing.
    await api.call("POST", `${base}/students/${ana.id}/promotions`, { cookie: coach.cookie, json: { belt: "black", stripes: 0, promotedOn: daysAgo(1) } });
    expect((await page()).data.rank).toEqual({ classes: 1, needed: 0, since: daysAgo(1) });
  });
});

describe("a student's own check-in code", () => {
  it("is four digits, one per student, and finds them at the tablet", async () => {
    const { base, owner, student, classId, onPlan } = await academy("codigo");
    const ana = await student("Ana Lima");
    const rui = await student("Rui Paz");
    expect(ana.checkInCode).toMatch(/^\d{4}$/);
    expect(rui.checkInCode).not.toBe(ana.checkInCode);
    const unused = ["0000", "0001", "0002"].find((code) => code !== ana.checkInCode && code !== rui.checkInCode)!;
    // Ana owes months from long ago: late whatever today's day is.
    await onPlan(ana.id);
    await api.call("POST", `${base}/payments`, { cookie: owner.cookie, json: { studentId: ana.id, amountCents: 4500, method: "cash", paidOn: today, coversFrom: addMonths(month, -3), months: 1 } });

    const tablet = owner.cookie;
    const handOver = () => api.call("POST", `${base}/classes/${classId}/kiosk`, { cookie: tablet, json: { date: today, pin: "4821" } });
    const type = (code: string) => api.call("POST", "/kiosk/code", { cookie: tablet, json: { code }, lang: "pt" });
    // To a session that was not handed over, there are no codes to try.
    expect((await type(ana.checkInCode)).status).toBe(404);
    expect((await handOver()).status).toBe(204);

    expect((await type("12a4")).status).toBe(400);
    const wrong = await type(unused);
    expect(wrong.status).toBe(404);
    expect(wrong.data).toEqual({ error: "Código não encontrado. Confira o número ou digite seu nome." });
    // The code says who it is, for the screen to ask them to confirm; nothing about fees unless the owner chose so.
    expect((await type(ana.checkInCode)).data).toEqual({ studentId: ana.id, feeLate: false });
    // The names on the screen carry neither codes nor fees.
    expect(Object.keys((await api.call("GET", "/kiosk", { cookie: tablet })).data.students[0]).sort()).toEqual(["belt", "id", "name", "present", "stripes"]);

    // The owner turns the notice on (from another device: this one is the students' now).
    const phone = await api.signIn("dono_codigo@example.com");
    expect((await api.call("PATCH", `${base}/billing/settings`, { cookie: phone, json: {} })).status).toBe(400);
    expect((await api.call("PATCH", `${base}/billing/settings`, { cookie: phone, json: { kioskFeeNotice: true } })).data).toEqual({ billingDueDay: 8, kioskFeeNotice: true });
    expect((await type(ana.checkInCode)).data).toEqual({ studentId: ana.id, feeLate: true });
    expect((await type(rui.checkInCode)).data).toEqual({ studentId: rui.id, feeLate: false });

    // Codes that are nobody's add up; after too many the device takes names only, until it is handed over again.
    for (let i = 1; i < 20; i++) expect((await type(unused)).status).toBe(404);
    const off = await type(ana.checkInCode);
    expect(off.status).toBe(429);
    expect(off.data).toEqual({ error: "Códigos errados demais neste aparelho. Digite seu nome." });
    expect((await api.call("POST", "/kiosk/check-in", { cookie: tablet, json: { studentId: ana.id } })).status).toBe(204);
    expect((await api.call("POST", "/kiosk/unlock", { cookie: tablet, json: { pin: "4821" } })).status).toBe(204);
    expect((await handOver()).status).toBe(204);
    expect((await type(ana.checkInCode)).status).toBe(200);
  });

  it("is given by the migration to the students already on record, one each", async () => {
    const { id, student } = await academy("antigos");
    for (const name of ["Ana Lima", "Rui Paz", "Bia Paz", "Leo Paz"]) await student(name);
    await api.db.update(s.students).set({ checkInCode: null });
    const migration = readFileSync(new URL("../server/db/migrations/0025_graduation_codes_freeze_family.sql", import.meta.url), "utf8");
    await api.db.execute(sql.raw(migration.split("--> statement-breakpoint").find((step) => step.includes(`UPDATE "students"`))!));
    const codes = (await api.db.select({ code: s.students.checkInCode }).from(s.students).where(eq(s.students.academyId, id))).map((x) => x.code);
    expect(codes.every((code) => /^\d{4}$/.test(code!))).toBe(true);
    expect(new Set(codes).size).toBe(4);
  });
});

describe("a membership on hold", () => {
  const plan = { id: "p", name: "Mensal", priceCents: 4500, periodMonths: 1 };
  const hold = (frozenFrom: string, frozenUntil: string | null = null) => ({ frozenFrom, frozenUntil });

  it("is not charged for the months it lasts", () => {
    // On hold this month with nothing in open before it.
    expect(billingStatus(plan, [{ coversFrom: "2026-09", months: 1 }], "2026-10-20", 8, hold("2026-10"))).toMatchObject({ status: "frozen", lateMonths: 0, owed: [] });
    expect(billingStatus(plan, [], "2026-10-20", 8, hold("2026-10", "2026-11")).status).toBe("frozen");
    // What was in open before the hold still is.
    expect(billingStatus(plan, [{ coversFrom: "2026-08", months: 1 }], "2026-10-20", 8, hold("2026-10"))).toMatchObject({ status: "late", lateMonths: 1, owed: ["2026-09"] });
    // Back from a hold: the months it lasted are not asked for, this one is.
    expect(billingStatus(plan, [{ coversFrom: "2026-08", months: 1 }], "2026-12-05", 8, hold("2026-09", "2026-11"))).toMatchObject({ status: "due", owed: ["2026-12"] });
    // A hold still to come changes nothing yet; a month paid is paid, on hold or not.
    expect(billingStatus(plan, [{ coversFrom: "2026-09", months: 1 }], "2026-10-20", 8, hold("2026-11")).status).toBe("late");
    expect(billingStatus(plan, [{ coversFrom: "2026-10", months: 1 }], "2026-10-20", 8, hold("2026-10")).status).toBe("paid");
    expect(billingStatus({ ...plan, priceCents: 0 }, [], "2026-10-20", 8, hold("2026-10")).status).toBe("exempt");
  });

  it("is set and ended by the owner, and keeps the student out of the missing ones", async () => {
    const { base, owner, coach, student, onPlan, fees } = await academy("trancar");
    const ana = await student("Ana Lima");
    await onPlan(ana.id);
    await api.db.update(s.students).set({ createdAt: new Date(Date.now() - 28 * 86_400_000) }).where(eq(s.students.id, ana.id));
    const missing = async () => (await api.call("GET", `${base}/inactive?days=14`, { cookie: coach.cookie })).data.students.map((x: { name: string }) => x.name);
    expect(await missing()).toEqual(["Ana Lima"]);
    expect(["due", "late"]).toContain((await fees(ana.id)).status);

    const freeze = `${base}/students/${ana.id}/freeze`;
    expect((await api.call("PUT", freeze, { cookie: coach.cookie, json: { from: month, until: null } })).status).toBe(403);
    expect((await api.call("PUT", freeze, { cookie: owner.cookie, json: { from: month, until: addMonths(month, -1) } })).status).toBe(400);
    expect((await api.call("PUT", freeze, { cookie: owner.cookie, json: { from: "2026-13", until: null } })).status).toBe(400);
    expect((await api.call("PUT", freeze, { cookie: owner.cookie, json: { from: month, until: addMonths(month, 2) } })).status).toBe(204);

    expect(await fees(ana.id)).toMatchObject({ status: "frozen", owed: [], frozenFrom: month, frozenUntil: addMonths(month, 2) });
    const overview = await api.call("GET", `${base}/billing`, { cookie: owner.cookie });
    expect(overview.data.month).toEqual({ receivedCents: 0, dueCents: 0, lateCents: 0 });
    expect((await api.call("GET", `${base}/finance`, { cookie: owner.cookie })).data.expected).toEqual({ monthlyCents: 0, paying: 0 });
    expect(await missing()).toEqual([]);
    // The staff see that it is on hold; fees stay the owner's.
    expect((await api.call("GET", `${base}/students/${ana.id}`, { cookie: coach.cookie })).data).toMatchObject({ frozenFrom: month, frozenUntil: addMonths(month, 2) });

    // Ended this month: it had not lasted a month yet, so nothing of it is left and this month counts again.
    expect((await api.call("DELETE", freeze, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("DELETE", freeze, { cookie: owner.cookie })).status).toBe(204);
    expect(await fees(ana.id)).toMatchObject({ frozenFrom: null, frozenUntil: null, owed: [month] });
    expect(await missing()).toEqual(["Ana Lima"]);
    // One that began months ago ends with last month: the months it lasted stay not charged.
    await api.call("PUT", freeze, { cookie: owner.cookie, json: { from: addMonths(month, -3), until: null } });
    await api.call("DELETE", freeze, { cookie: owner.cookie });
    expect(await fees(ana.id)).toMatchObject({ frozenFrom: addMonths(month, -3), frozenUntil: addMonths(month, -1), owed: [month] });
  });
});

describe("a family with one payer", () => {
  it("links students of the academy to who pays for them, one level deep", async () => {
    const { base, owner, coach, student, fees } = await academy("familia");
    const [pai, filha, filho] = [await student("Rui Paz"), await student("Bia Paz"), await student("Leo Paz")];
    const rival = await academy("vizinha");
    const stranger = await rival.student("De Fora");
    const pays = (id: string, payerId: string | null, cookie = owner.cookie) => api.call("PATCH", `${base}/students/${id}/payer`, { cookie, json: { payerId }, lang: "pt" });

    expect((await pays(filha.id, pai.id, coach.cookie)).status).toBe(403);
    expect((await pays(filha.id, filha.id)).status).toBe(400);
    expect((await pays(filha.id, stranger.id)).status).toBe(404);
    expect((await pays(filha.id, pai.id)).status).toBe(204);
    expect((await pays(filho.id, pai.id)).status).toBe(204);
    // Whoever is paid for cannot pay for someone, and whoever pays for others cannot be paid for.
    expect((await pays(filho.id, filha.id)).status).toBe(400);
    const chain = await pays(pai.id, filha.id);
    expect(chain.status).toBe(400);
    expect(chain.data.error).toContain("Quem paga tem de ser outro aluno");
    expect(await fees(filha.id)).toMatchObject({ payerId: pai.id });
    expect(await fees(pai.id)).toMatchObject({ payerId: null });

    // Back to paying for themselves.
    expect((await pays(filho.id, null)).status).toBe(204);
    expect(await fees(filho.id)).toMatchObject({ payerId: null });
    // The payer left the academy: nobody is paid for by someone who is off the fees.
    await api.call("PUT", `${base}/students/${pai.id}`, { cookie: coach.cookie, json: { name: "Rui Paz", belt: "white", stripes: 0, active: false } });
    expect(await fees(filha.id)).toMatchObject({ payerId: null });
  });
});
