import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { routed } from "../server/app";
import * as s from "../server/db/schema";
import { academyBody, testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;
type Session = Awaited<ReturnType<typeof api.user>>;
let owner: Session;
let coach: Session;
let outsider: Session;
let academy: { id: string; slug: string };
let rival: { id: string; slug: string };
let base: string;
let page: string;
/** A class open to trials and one closed to them, both on tomorrow's weekday. */
let open: string;
let closed: string;

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (date: string) => ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
const tomorrow = day(1);
const visitor = (n: number, extra: Record<string, unknown> = {}) => ({ classId: open, date: tomorrow, name: `Visitante ${n}`, phone: `+351 910 000 ${String(n).padStart(3, "0")}`, ...extra });
/** Sent without a session, as a visitor does; each from its own address unless told otherwise. */
let sender = 0;
const ask = (json: unknown, ip = `10.0.0.${++sender}`, to = page) => api.call("POST", `${to}/trials`, { json, ip });
const requests = (academyId = academy.id) => api.db.select().from(s.trialRequests).where(eq(s.trialRequests.academyId, academyId));
const openPage = (a: { id: string }, cookie: string, value = true) => api.call("PUT", `/academies/${a.id}/public-page`, { cookie, json: { open: value } });

beforeAll(async () => {
  api = await testApi();
  owner = await api.user("dono_exp");
  coach = await api.user("coach_exp");
  outsider = await api.user("fora_exp");
  academy = await api.approvedAcademy(owner.cookie, { name: "Ferro & Fogo", instagram: "ferrofogo", city: "Lisboa" });
  base = `/academies/${academy.id}`;
  page = `/public/academies/${academy.slug}`;
  await api.call("POST", `${base}/join`, { cookie: coach.cookie });
  await api.call("PUT", `${base}/staff/${coach.id}`, { cookie: owner.cookie });
  const klass = async (title: string, startTime: string, extra: Record<string, unknown> = {}) =>
    (await api.call("POST", `${base}/classes`, { cookie: coach.cookie, json: { weekday: weekdayOf(tomorrow), startTime, durationMin: 60, title, kind: "gi", ...extra } })).data.id as string;
  open = await klass("Iniciantes", "19:00");
  closed = await klass("Competição", "20:00", { trial: false });
  const other = await api.user("rival_exp");
  rival = await api.approvedAcademy(other.cookie, { name: "Academia Rival", instagram: "rivalexp", city: "Porto" });
  await openPage(rival, other.cookie);
});
afterAll(() => api.close());

describe("an academy's public page", () => {
  it("exists only once its owner opens it, and shows nothing private", async () => {
    expect((await api.call("GET", page)).status).toBe(404);
    expect((await ask(visitor(0))).status).toBe(404);
    expect((await api.call("GET", `${page}/preview`)).status).toBe(404);
    expect((await openPage(academy, coach.cookie)).status).toBe(403);
    expect((await openPage(academy, owner.cookie)).data).toEqual({ trialsOpen: true });
    expect((await api.call("GET", base, { cookie: coach.cookie })).data.trialsOpen).toBe(true);

    // No session: anyone with the address.
    const res = await api.call("GET", page);
    expect(res.status).toBe(200);
    expect(Object.keys(res.data.academy).sort()).toEqual(["address", "affiliation", "city", "country", "instagram", "name", "phone", "postalCode", "slug", "website"]);
    expect(res.data.academy).toMatchObject({ name: "Ferro & Fogo", city: "Lisboa" });
    // Only the class open to trials, on each of its dates in the next two weeks.
    expect(res.data.slots).toEqual([tomorrow, day(8)].map((date) => ({ classId: open, date, title: "Iniciantes", startTime: "19:00", durationMin: 60, kind: "gi" })));
    // A cancelled date is not offered.
    await api.call("PUT", `${base}/classes/${open}/occurrences/${day(8)}`, { cookie: coach.cookie, json: { cancelled: true } });
    expect((await api.call("GET", page)).data.slots.map((x: { date: string }) => x.date)).toEqual([tomorrow]);

    // An academy still under review cannot open one.
    const waiting = await api.call("POST", "/academies", { cookie: outsider.cookie, json: academyBody({ name: "Ainda Não", instagram: "aindanao" }) });
    expect((await openPage(waiting.data, outsider.cookie)).status).toBe(403);
    expect((await api.call("GET", `/public/academies/${waiting.data.slug}`)).status).toBe(404);
  });

  it("is found by name or city, among the academies that opened theirs", async () => {
    const find = async (q: string) => (await api.call("GET", `/public/academies?q=${encodeURIComponent(q)}`)).data;
    expect(await find("")).toEqual([
      { name: "Academia Rival", slug: rival.slug, city: "Porto", country: "PT" },
      { name: "Ferro & Fogo", slug: academy.slug, city: "Lisboa", country: "PT" },
    ]);
    expect((await find("lisb")).map((a: { slug: string }) => a.slug)).toEqual([academy.slug]);
    expect((await find("rival")).map((a: { slug: string }) => a.slug)).toEqual([rival.slug]);
    expect(await find("ainda")).toEqual([]);
    expect(await find("%")).toEqual([]);
  });

  it("gives link-preview robots its name and the invitation, escaped", async () => {
    const res = await api.call("GET", `${page}/preview`, { lang: "pt" });
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.data).toContain('<meta property="og:title" content="Aula experimental · Ferro &amp; Fogo" />');
    expect(res.data).toContain(`<meta property="og:url" content="http://localhost:8799/a/${academy.slug}" />`);
    expect(res.data).toContain("em Lisboa");
    expect(res.data).not.toContain("Ferro & Fogo");
    // A robot's request for the page itself is answered by that preview; nothing else is rerouted.
    expect(routed(new Request(`https://rolar.app/a/${academy.slug}`)).url).toBe(`https://rolar.app/api/public/academies/${academy.slug}/preview`);
    for (const other of ["https://rolar.app/a", "https://rolar.app/a/x/y", "https://rolar.app/api/health", "https://rolar.app/academia/x"]) expect(routed(new Request(other)).url).toBe(other);
  });
});

describe("a visitor's request", () => {
  it("is taken for an open class and day, once, and nothing else", async () => {
    expect((await ask(visitor(1, { note: "Tenho 30 anos, nunca treinei" }))).status).toBe(201);
    expect(await requests()).toMatchObject([{ classId: open, date: tomorrow, name: "Visitante 1", phone: "+351 910 000 001", note: "Tenho 30 anos, nunca treinei", status: "pending", studentId: null }]);
    // The same person again: still one request.
    expect((await ask(visitor(1))).status).toBe(201);
    expect(await requests()).toHaveLength(1);

    expect((await ask(visitor(2, { phone: "liga-me" }))).status).toBe(400);
    expect((await ask(visitor(2, { name: "" }))).status).toBe(400);
    for (const gone of [{ classId: closed }, { date: day(2) }, { date: day(-6) }, { date: day(8) }, { date: day(15) }, { classId: "nope" }]) expect((await ask(visitor(2, gone))).status).toBe(409);
    // A class of another academy cannot be asked for through this page.
    const theirs = await api.db.insert(s.academyClasses).values({ academyId: rival.id, weekday: weekdayOf(tomorrow), startTime: "18:00", durationMin: 60, title: "Deles", kind: "gi" }).returning({ id: s.academyClasses.id });
    expect((await ask(visitor(2, { classId: theirs[0].id }))).status).toBe(409);
    // A robot fills in the field people never see: it hears "done", and nothing is kept.
    expect((await ask(visitor(2, { website: "http://spam.example" }))).status).toBe(201);
    expect(await requests()).toHaveLength(1);
  });

  it("tells the staff once per burst: in the app, and the owner by e-mail without the visitor's data", async () => {
    const unread = async (who: Session) => (await api.call("GET", "/me/notifications", { cookie: who.cookie })).data.filter((n: { type: string; readAt: string | null }) => n.type === "trial_request" && !n.readAt);
    expect(await unread(owner)).toMatchObject([{ actor: null, targetId: academy.id }]);
    expect(await unread(coach)).toHaveLength(1);
    expect(await unread(outsider)).toHaveLength(0);
    const sent = api.mails.filter((m) => m.subject.includes("Ferro & Fogo"));
    expect(sent).toMatchObject([{ to: "dono_exp@example.com" }]);
    expect(sent[0].text).toContain(`http://localhost:8799/academia/${academy.slug}/experimentais`);
    expect(sent[0].text).toContain("Iniciantes");
    expect(sent[0].text).not.toMatch(/Visitante|910 000/);

    // Another request before anyone looked: no second notice, no second e-mail.
    expect((await ask(visitor(3))).status).toBe(201);
    expect(await unread(owner)).toHaveLength(1);
    expect(api.mails.filter((m) => m.subject.includes("Ferro & Fogo"))).toHaveLength(1);
    // Once read, the next one tells them again.
    await api.call("POST", "/me/notifications/read", { cookie: owner.cookie });
    expect((await ask(visitor(4))).status).toBe(201);
    expect(await unread(owner)).toHaveLength(1);
    expect(api.mails.filter((m) => m.subject.includes("Ferro & Fogo"))).toHaveLength(2);
  });

  it("is capped per sender and per academy", async () => {
    const theirs = (await api.db.select({ id: s.academyClasses.id }).from(s.academyClasses).where(eq(s.academyClasses.academyId, rival.id)))[0].id;
    const toRival = (n: number, ip: string) => ask(visitor(n, { classId: theirs }), ip, `/public/academies/${rival.slug}`);
    for (let n = 100; n < 105; n++) expect((await toRival(n, "9.9.9.9")).status).toBe(201);
    expect((await toRival(105, "9.9.9.9")).status).toBe(429);
    // The cap follows the sender across academies, and not other senders.
    expect((await ask(visitor(105), "9.9.9.9")).status).toBe(429);
    expect((await toRival(105, "9.9.9.8")).status).toBe(201);
    // The address itself is not kept.
    expect(JSON.stringify(await requests(rival.id))).not.toContain("9.9.9.");

    await api.db.insert(s.trialRequests).values(Array.from({ length: 34 }, (_, n) => ({ academyId: rival.id, classId: theirs, date: tomorrow, name: "Enchente", phone: `+351 920 000 ${n}00`, senderHash: `flood-${n}` })));
    expect(await requests(rival.id)).toHaveLength(40);
    expect((await toRival(200, "9.9.9.7")).status).toBe(429);
    expect((await ask(visitor(200), "9.9.9.7")).status).toBe(201);
  });
});

describe("the staff", () => {
  it("alone see the requests and follow each one until it becomes a student", async () => {
    expect((await api.call("GET", `${base}/trials`)).status).toBe(401);
    expect((await api.call("GET", `${base}/trials`, { cookie: outsider.cookie })).status).toBe(403);
    const list = async () => (await api.call("GET", `${base}/trials`, { cookie: coach.cookie })).data as { id: string; name: string; status: string; studentId: string | null }[];
    const first = (await list()).find((r) => r.name === "Visitante 1")!;
    expect(first).toMatchObject({ classId: open, date: tomorrow, title: "Iniciantes", startTime: "19:00", phone: "+351 910 000 001", status: "pending" });
    expect(first).not.toHaveProperty("senderHash");

    const set = (id: string, status: string, cookie = coach.cookie) => api.call("PATCH", `${base}/trials/${id}`, { cookie, json: { status } });
    expect((await set(first.id, "confirmed", outsider.cookie)).status).toBe(403);
    expect((await set(first.id, "joined")).status).toBe(400);
    expect((await set(first.id, "confirmed")).data).toEqual({ id: first.id, status: "confirmed" });
    expect((await set(first.id, "came")).status).toBe(200);
    // A request of another academy is not reachable through this one.
    const theirs = (await requests(rival.id))[0].id;
    expect((await set(theirs, "came")).status).toBe(404);
    expect((await api.call("DELETE", `${base}/trials/${theirs}`, { cookie: owner.cookie })).status).toBe(404);

    // Making the record from the request links the two, once.
    const students = async () => (await api.call("GET", `${base}/students`, { cookie: coach.cookie })).data.length as number;
    const before = await students();
    const record = { name: "Visitante 1", belt: "white", stripes: 0, phone: "+351 910 000 001" };
    expect((await api.call("POST", `${base}/students?trial=${theirs}`, { cookie: coach.cookie, json: record })).status).toBe(404);
    expect(await students()).toBe(before);
    const made = await api.call("POST", `${base}/students?trial=${first.id}`, { cookie: coach.cookie, json: record });
    expect(made.status).toBe(201);
    expect((await list()).find((r) => r.id === first.id)).toMatchObject({ status: "joined", studentId: made.data.id });
    expect((await api.call("POST", `${base}/students?trial=${first.id}`, { cookie: coach.cookie, json: record })).status).toBe(404);
    expect(await students()).toBe(before + 1);
    expect((await set(first.id, "missed")).status).toBe(409);

    // A request is deleted by hand, or with the record made from it.
    const other = (await list()).find((r) => r.name === "Visitante 3")!;
    expect((await api.call("DELETE", `${base}/trials/${other.id}`, { cookie: outsider.cookie })).status).toBe(403);
    expect((await api.call("DELETE", `${base}/trials/${other.id}`, { cookie: coach.cookie })).status).toBe(204);
    expect((await api.call("DELETE", `${base}/students/${made.data.id}`, { cookie: owner.cookie })).status).toBe(204);
    expect((await list()).map((r) => r.name).sort()).toEqual(["Visitante 200", "Visitante 4"]);
  });

  it("keep a request 90 days after its class, and the owner sees how many came and joined", async () => {
    const [joined] = await api.db.insert(s.students).values({ academyId: academy.id, name: "Antiga Aluna", belt: "white", stripes: 0 }).returning({ id: s.students.id });
    const past = (name: string, offset: number, status: "pending" | "came" | "missed" | "joined", studentId: string | null = null) => ({ academyId: academy.id, classId: open, date: day(offset), name, phone: "+351 930 000 000", status, studentId, senderHash: "x" });
    await api.db.insert(s.trialRequests).values([past("Veio", -10, "came"), past("Faltou", -20, "missed"), past("Ficou", -30, "joined", joined.id), past("Velho", -92, "missed"), past("Velha aluna", -92, "joined", joined.id)]);

    const names = (await api.call("GET", `${base}/trials`, { cookie: owner.cookie })).data.map((r: { name: string }) => r.name);
    expect(names).toEqual(expect.arrayContaining(["Veio", "Faltou", "Ficou", "Velha aluna"]));
    expect(names).not.toContain("Velho");
    expect(await requests()).toHaveLength(names.length);

    // Classes that already happened, in the days requests are kept: the ones still to come do not count yet.
    expect((await api.call("GET", `${base}/finance`, { cookie: owner.cookie })).data.trials).toEqual({ asked: 3, came: 2, joined: 1, days: 90 });
    expect((await api.call("GET", `${base}/finance`, { cookie: coach.cookie })).status).toBe(403);
  });
});
