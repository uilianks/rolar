// What a student reads once they sign in: the records an academy keeps under the e-mail of their login,
// that academy's timetable and events, and nothing of anyone else or of the staff's side of the record.
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as s from "../server/db/schema";
import { testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;
beforeAll(async () => {
  api = await testApi();
});
afterAll(() => api.close());

const today = new Date().toISOString().slice(0, 10);

/** An academy with its owner, a class and a monthly plan; `student` puts someone on its roll. */
async function academy(name: string) {
  const owner = await api.user(`dono_${name}`);
  const a = await api.approvedAcademy(owner.cookie, { name: `Academia ${name}`, instagram: name });
  const base = `/academies/${a.id}`;
  const record = (who: string, extra: object = {}) => ({ name: who, belt: "blue", stripes: 2, ...extra });
  const student = async (who: string, extra: object = {}) => (await api.call("POST", `${base}/students`, { cookie: owner.cookie, json: record(who, extra) })).data as { id: string; checkInCode: string };
  const save = (id: string, who: string, extra: object = {}) => api.call("PUT", `${base}/students/${id}`, { cookie: owner.cookie, json: record(who, extra) });
  await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: { weekday: 1, startTime: "19:00", durationMin: 60, title: "Gi", kind: "gi" } });
  const plan = await api.call("POST", `${base}/plans`, { cookie: owner.cookie, json: { name: "Mensal", priceCents: 4500, periodMonths: 1 } });
  return { id: a.id, slug: a.slug, base, owner, student, save, planId: plan.data.id as string };
}

describe("a student's own record", () => {
  it("opens to whoever signs in with the e-mail on it, without the staff's side of it", async () => {
    const { id, slug, base, owner, student, planId } = await academy("propria");
    // The staff typed the address with capitals: it is the same address.
    const ana = await student("Ana Lima", { email: "Ana_Aluna@Example.com", phone: "+351 910 000 000", birthDate: "1995-03-02", emergencyName: "Rui", notes: "Só a equipe lê", healthConsent: true, healthNotes: "Joelho" });
    const bia = await student("Bia Reis");
    await api.call("PATCH", `${base}/students/${ana.id}/plan`, { cookie: owner.cookie, json: { planId } });
    await api.call("POST", `${base}/payments`, { cookie: owner.cookie, json: { studentId: ana.id, amountCents: 4500, method: "cash", paidOn: today, coversFrom: today.slice(0, 7), months: 1, note: "nota do dono" } });
    await api.call("POST", `${base}/students/${ana.id}/promotions`, { cookie: owner.cookie, json: { belt: "blue", stripes: 3, promotedOn: today } });

    const account = await api.user("ana_aluna");
    const me = await api.call("GET", "/me", { cookie: account.cookie });
    expect(me.data.memberships).toEqual([]);
    expect(me.data.students).toEqual([{ id: ana.id, name: "Ana Lima", belt: "blue", stripes: 3, academy: { id, name: "Academia propria", slug } }]);

    const own = await api.call("GET", `/me/students/${ana.id}`, { cookie: account.cookie });
    expect(own.status).toBe(200);
    expect(own.data).toMatchObject({ name: "Ana Lima", belt: "blue", stripes: 3, checkInCode: ana.checkInCode, rank: { classes: 0, needed: 60, since: today }, promotions: [{ belt: "blue", stripes: 3 }] });
    expect(own.data.fees).toMatchObject({ status: "paid", plan: { name: "Mensal", priceCents: 4500 }, paidThrough: today.slice(0, 7), paidBy: null });
    expect(own.data.fees.payments).toEqual([{ id: expect.any(String), amountCents: 4500, method: "cash", paidOn: today, coversFrom: today.slice(0, 7), months: 1 }]);
    // How to reach them and what the staff wrote about them are not theirs to read here.
    for (const hidden of ["email", "phone", "birthDate", "emergencyName", "emergencyPhone", "notes", "healthNotes"]) expect(own.data).not.toHaveProperty(hidden);

    // Someone else's record is not found; the staff's pages stay shut.
    expect((await api.call("GET", `/me/students/${bia.id}`, { cookie: account.cookie })).status).toBe(404);
    for (const path of ["/students", `/students/${ana.id}`, "/billing", `/students/${ana.id}/payments`, `/calendar?from=${today}&to=${today}`, "/ranking"]) {
      expect((await api.call("GET", `${base}${path}`, { cookie: account.cookie })).status, path).toBe(403);
    }
    expect((await api.call("PUT", `${base}/students/${ana.id}`, { cookie: account.cookie, json: { name: "Ana Lima", belt: "black", stripes: 0 } })).status).toBe(403);

    // The academy's timetable and what is coming up are for its students too, and for no one outside it.
    const outsider = await api.user("fora_propria");
    for (const path of ["/classes", "/events"]) {
      expect((await api.call("GET", `${base}${path}`, { cookie: account.cookie })).status, path).toBe(200);
      expect((await api.call("GET", `${base}${path}`, { cookie: outsider.cookie })).status, path).toBe(403);
    }
    expect((await api.call("GET", "/me", { cookie: outsider.cookie })).data.students).toEqual([]);
    expect((await api.call("GET", `/me/students/${ana.id}`, { cookie: outsider.cookie })).status).toBe(404);
    expect((await api.call("GET", `/me/students/${ana.id}`)).status).toBe(401);
  });

  it("follows the record: no e-mail on it, or a student who left, and it closes", async () => {
    const { base, student, save } = await academy("segue");
    const caio = await student("Caio Melo", { email: "caio_aluno@example.com" });
    const account = await api.user("caio_aluno");
    const sees = async () => ({
      listed: (await api.call("GET", "/me", { cookie: account.cookie })).data.students.length,
      record: (await api.call("GET", `/me/students/${caio.id}`, { cookie: account.cookie })).status,
      classes: (await api.call("GET", `${base}/classes`, { cookie: account.cookie })).status,
    });
    expect(await sees()).toEqual({ listed: 1, record: 200, classes: 200 });

    await save(caio.id, "Caio Melo");
    expect(await sees()).toEqual({ listed: 0, record: 404, classes: 403 });
    await save(caio.id, "Caio Melo", { email: "caio_aluno@example.com", active: false });
    expect(await sees()).toEqual({ listed: 0, record: 404, classes: 403 });
    await save(caio.id, "Caio Melo", { email: "caio_aluno@example.com" });
    expect(await sees()).toEqual({ listed: 1, record: 200, classes: 200 });

    // The login is what proves the address: an account whose e-mail is not confirmed reads nothing.
    await api.db.update(s.user).set({ emailVerified: false }).where(eq(s.user.id, account.id));
    expect(await sees()).toEqual({ listed: 0, record: 404, classes: 403 });
  });

  it("lets a parent read each child's record, in every academy that has their e-mail", async () => {
    const one = await academy("familia");
    const other = await academy("outra");
    const kids = [await one.student("Leo Paz", { email: "mae_paz@example.com" }), await one.student("Mia Paz", { email: "mae_paz@example.com" })];
    const elsewhere = await other.student("Leo Paz", { email: "mae_paz@example.com" });
    await one.student("Noa Sá", { email: "outra_mae@example.com" });

    const parent = await api.user("mae_paz");
    const { students } = (await api.call("GET", "/me", { cookie: parent.cookie })).data as { students: { id: string; academy: { id: string } }[] };
    expect(students.map((r) => r.id).sort()).toEqual([...kids.map((k) => k.id), elsewhere.id].sort());
    expect(students.filter((r) => r.academy.id === one.id)).toHaveLength(2);
    for (const k of [...kids, elsewhere]) expect((await api.call("GET", `/me/students/${k.id}`, { cookie: parent.cookie })).status).toBe(200);
  });
});
