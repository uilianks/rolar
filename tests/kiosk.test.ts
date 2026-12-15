// The roll call the students take themselves, on a device staff hand over (server/routes/kiosk.ts):
// until the PIN is given that session takes names for one roll call and answers nothing else.
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;

beforeAll(async () => {
  api = await testApi();
});
afterAll(() => api.close());

const today = new Date().toISOString().slice(0, 10);
const weekday = ((new Date().getUTCDay() + 6) % 7) + 1;

/** An academy with a class today, two students on the roll, and the owner signed in on two devices. */
async function academy(name: string) {
  const owner = await api.user(name);
  const a = await api.approvedAcademy(owner.cookie, { name: `Academia ${name}`, instagram: name });
  const base = `/academies/${a.id}`;
  const student = async (who: string, extra: object = {}) => (await api.call("POST", `${base}/students`, { cookie: owner.cookie, json: { name: who, belt: "blue", stripes: 2, phone: "+351 910 000 000", ...extra } })).data.id as string;
  const ana = await student("Ana Lima");
  const rui = await student("Rui Paz");
  const k = await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: { weekday, startTime: "00:00", durationMin: 60, title: "Gi", kind: "gi" } });
  const sheet = `${base}/classes/${k.data.id}/attendance`;
  const present = async (cookie: string) => (await api.call("GET", `${sheet}?date=${today}&tz=UTC`, { cookie })).data.students.filter((x: { present: boolean }) => x.present).map((x: { name: string }) => x.name);
  return { base, ana, rui, student, sheet, present, handOver: `${base}/classes/${k.data.id}/kiosk`, tablet: owner.cookie, phone: await api.signIn(`${name}@example.com`) };
}

describe("a device handed to the students", () => {
  it("takes their names for one roll call, and nothing else, until staff give the PIN", async () => {
    const { base, ana, student, present, handOver, tablet, phone } = await academy("dona_bancada");
    const gone = await student("Saiu Faz Tempo", { active: false });
    const rival = await api.user("rival_bancada");
    const b = await api.approvedAcademy(rival.cookie, { name: "Academia Vizinha", instagram: "vizinha_bancada" });
    const stranger = (await api.call("POST", `/academies/${b.id}/students`, { cookie: rival.cookie, json: { name: "De Fora", belt: "white", stripes: 0 } })).data.id;

    // Only staff hand a device over, for a day of that class, with a PIN of four digits.
    expect((await api.call("POST", handOver, { cookie: rival.cookie, json: { date: today, pin: "4821" } })).status).toBe(403);
    expect((await api.call("POST", handOver, { cookie: tablet, json: { date: today, pin: "48a1" } })).status).toBe(400);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    expect((await api.call("POST", handOver, { cookie: tablet, json: { date: tomorrow, pin: "4821" } })).status).toBe(400);
    // To a session that was not handed over, the kiosk does not exist.
    expect((await api.call("GET", "/kiosk", { cookie: tablet })).status).toBe(404);
    expect((await api.call("POST", "/kiosk/check-in", { cookie: tablet, json: { studentId: ana } })).status).toBe(404);
    expect((await api.call("GET", "/kiosk")).status).toBe(401);

    expect((await api.call("POST", handOver, { cookie: tablet, json: { date: today, pin: "4821" } })).status).toBe(204);

    // The tablet's session is shut out of everything else: the account, the fees, the records, the login routes.
    const shut = await api.call("GET", "/me", { cookie: tablet, lang: "pt" });
    expect(shut.status).toBe(423);
    expect(shut.data).toEqual({ error: "Este aparelho está liberado só para a chamada" });
    for (const path of ["/billing", "/students", `/students/${ana}`, "/plans", "/staff"]) expect((await api.call("GET", base + path, { cookie: tablet })).status).toBe(423);
    expect((await api.call("GET", "/auth/get-session", { cookie: tablet })).status).toBe(423);
    expect((await api.call("POST", "/auth/sign-out", { cookie: tablet, json: {} })).status).toBe(423);
    expect((await api.call("POST", handOver, { cookie: tablet, json: { date: today, pin: "0000" } })).status).toBe(423);
    // The same person on another device is not affected.
    expect((await api.call("GET", "/me", { cookie: phone })).status).toBe(200);
    expect((await api.call("GET", "/kiosk", { cookie: phone })).status).toBe(404);

    // What the students see: the class, and name and belt of who is on the roll.
    const screen = await api.call("GET", "/kiosk", { cookie: tablet });
    expect(screen.data).toMatchObject({ academy: { name: "Academia dona_bancada" }, class: { title: "Gi", startTime: "00:00" }, date: today });
    expect(screen.data.students).toEqual([
      { id: ana, name: "Ana Lima", belt: "blue", stripes: 2, present: false },
      { id: expect.any(String), name: "Rui Paz", belt: "blue", stripes: 2, present: false },
    ]);

    // A student confirms their own name; twice is once. Not someone who left, nor someone from another academy.
    expect((await api.call("POST", "/kiosk/check-in", { cookie: tablet, json: { studentId: ana } })).status).toBe(204);
    expect((await api.call("POST", "/kiosk/check-in", { cookie: tablet, json: { studentId: ana } })).status).toBe(204);
    expect((await api.call("POST", "/kiosk/check-in", { cookie: tablet, json: { studentId: gone } })).status).toBe(404);
    expect((await api.call("POST", "/kiosk/check-in", { cookie: tablet, json: { studentId: stranger } })).status).toBe(404);
    expect((await api.call("GET", "/kiosk", { cookie: tablet })).data.students.map((x: { present: boolean }) => x.present)).toEqual([true, false]);
    expect(await present(phone)).toEqual(["Ana Lima"]);

    // A wrong PIN keeps it shut; the right one gives the device back.
    const wrong = await api.call("POST", "/kiosk/unlock", { cookie: tablet, json: { pin: "0000" }, lang: "pt" });
    expect(wrong.status).toBe(403);
    expect(wrong.data).toEqual({ error: "PIN incorreto. Restam 4 tentativas." });
    expect((await api.call("GET", "/me", { cookie: tablet })).status).toBe(423);
    expect((await api.call("POST", "/kiosk/unlock", { cookie: tablet, json: { pin: "4821" } })).status).toBe(204);
    expect((await api.call("GET", "/me", { cookie: tablet })).status).toBe(200);
    expect((await api.call("GET", "/kiosk", { cookie: tablet })).status).toBe(404);
    expect(await present(tablet)).toEqual(["Ana Lima"]);
  });

  it("ends the session at the fifth wrong PIN", async () => {
    const { handOver, tablet, phone } = await academy("dona_palpite");
    await api.call("POST", handOver, { cookie: tablet, json: { date: today, pin: "4821" } });
    for (const left of [4, 3, 2, 1]) {
      const guess = await api.call("POST", "/kiosk/unlock", { cookie: tablet, json: { pin: `000${left}` }, lang: "en" });
      expect([guess.status, guess.data.error]).toEqual([403, `Wrong PIN. ${left === 1 ? "1 try left" : `${left} tries left`}.`]);
    }
    expect((await api.call("POST", "/kiosk/unlock", { cookie: tablet, json: { pin: "0005" } })).status).toBe(401);
    // Not even the right PIN now: whoever was guessing is at the login screen.
    expect((await api.call("POST", "/kiosk/unlock", { cookie: tablet, json: { pin: "4821" } })).status).toBe(401);
    expect((await api.call("GET", "/me", { cookie: tablet })).status).toBe(401);
    expect((await api.call("GET", "/me", { cookie: phone })).status).toBe(200);

    // A new hand-over starts counting again.
    await api.call("POST", handOver, { cookie: phone, json: { date: today, pin: "1111" } });
    expect((await api.call("POST", "/kiosk/unlock", { cookie: phone, json: { pin: "2222" } })).status).toBe(403);
    await api.call("POST", "/kiosk/unlock", { cookie: phone, json: { pin: "1111" } });
    await api.call("POST", handOver, { cookie: phone, json: { date: today, pin: "1111" } });
    expect((await api.call("POST", "/kiosk/unlock", { cookie: phone, json: { pin: "2222" }, lang: "pt" })).data).toEqual({ error: "PIN incorreto. Restam 4 tentativas." });
  });

  it("keeps the names the students confirmed when a coach saves a sheet opened before them", async () => {
    const { ana, rui, sheet, present, handOver, tablet, phone } = await academy("dona_folha");
    // The coach has the sheet open on the phone, with nobody on it yet; then Ana confirms at the tablet.
    expect(await present(phone)).toEqual([]);
    await api.call("POST", handOver, { cookie: tablet, json: { date: today, pin: "4821" } });
    await api.call("POST", "/kiosk/check-in", { cookie: tablet, json: { studentId: ana } });

    // The coach ticks Rui and saves: the sheet never saw Ana, and does not take her off.
    await api.call("PUT", sheet, { cookie: phone, json: { date: today, studentIds: [rui], untickedIds: [], topic: "Guarda" } });
    expect(await present(phone)).toEqual(["Ana Lima", "Rui Paz"]);
    // Ticking someone who confirmed in the meantime is not an error, and un-ticking takes off just that name.
    await api.call("PUT", sheet, { cookie: phone, json: { date: today, studentIds: [ana], untickedIds: [rui] } });
    expect(await present(phone)).toEqual(["Ana Lima"]);
  });
});
