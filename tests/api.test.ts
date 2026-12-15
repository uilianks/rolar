import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import * as s from "../server/db/schema";
import { academyBody, testApi } from "./helpers";

let api: Awaited<ReturnType<typeof testApi>>;

beforeAll(async () => {
  api = await testApi();
});
afterAll(() => api.close());

/** A signed-in account that asked to join the staff and was accepted by the owner. */
async function coachOf(academyId: string, ownerCookie: string, username: string) {
  const coach = await api.user(username);
  await api.call("POST", `/academies/${academyId}/join`, { cookie: coach.cookie });
  const res = await api.call("PUT", `/academies/${academyId}/staff/${coach.id}`, { cookie: ownerCookie });
  if (res.status !== 204) throw new Error(`accept coach: ${res.status}`);
  return coach;
}

describe("auth and onboarding", () => {
  it("logs in with an e-mail code and starts without a profile", async () => {
    const cookie = await api.signIn("novo@example.com");
    const me = await api.call("GET", "/me", { cookie });
    expect(me.status).toBe(200);
    expect(me.data.user.email).toBe("novo@example.com");
    expect(me.data.profile).toBeNull();
  });

  it("rejects requests without a session", async () => {
    expect((await api.call("GET", "/me")).status).toBe(401);
    expect((await api.call("GET", "/academies?q=tatame")).status).toBe(401);
  });

  it("refuses users under 13", async () => {
    const cookie = await api.signIn("crianca@example.com");
    const res = await api.call("POST", "/me/profile", {
      cookie,
      json: { username: "crianca", name: "C", birthYear: new Date().getFullYear() - 10, belt: "white", stripes: 0 },
    });
    expect(res.status).toBe(400);
  });

  it("keeps usernames unique", async () => {
    await api.user("unico");
    const cookie = await api.signIn("outro-unico@example.com");
    const res = await api.call("POST", "/me/profile", {
      cookie,
      json: { username: "unico", name: "X", birthYear: 1990, belt: "white", stripes: 0 },
    });
    expect(res.status).toBe(409);
  });
});

describe("reports", () => {
  it("accepts reports", async () => {
    const a = await api.user("relatora");
    const res = await api.call("POST", "/reports", { cookie: a.cookie, json: { targetType: "user", targetId: "x", reason: "perfil falso" } });
    expect(res.status).toBe(201);
  });
});

describe("bad requests", () => {
  it("answers 400, never 500, to input that fails validation", async () => {
    const owner = await api.user("dona_pedidos");
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Pedidos", instagram: "pedidos" });
    const k = await api.call("POST", `/academies/${a.id}/classes`, { cookie: owner.cookie, json: { weekday: 1, startTime: "19:00", durationMin: 60, title: "Gi", kind: "gi" } });
    expect((await api.call("GET", `/academies/${a.id}/calendar`, { cookie: owner.cookie })).status).toBe(400);
    expect((await api.call("GET", `/academies/${a.id}/classes/${k.data.id}/attendance?date=abc`, { cookie: owner.cookie, lang: "pt" })).data).toEqual({ error: "Pedido inválido" });
    expect((await api.call("POST", `/academies/${a.id}/students`, { cookie: owner.cookie, json: { name: "Ana Lima", belt: "rainbow", stripes: 0 } })).status).toBe(400);
    // A change that changes nothing is not an error.
    expect((await api.call("PATCH", "/me/profile", { cookie: owner.cookie, json: {} })).data.username).toBe("dona_pedidos");
  });

  it("stores web links only", async () => {
    const owner = await api.user("dona_links");
    const event = (url: string) => ({ kind: "seminar", title: "Seminário", startsAt: new Date(Date.now() + 86_400_000).toISOString(), url });
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Links", instagram: "links" });
    expect((await api.call("POST", `/academies/${a.id}/events`, { cookie: owner.cookie, json: event("javascript:alert(1)") })).status).toBe(400);
    expect((await api.call("POST", `/academies/${a.id}/events`, { cookie: owner.cookie, json: event("https://exemplo.pt/seminario") })).status).toBe(201);
    expect((await api.call("POST", "/academies", { cookie: (await api.user("outra_links")).cookie, json: academyBody({ name: "Com Site", website: "tel:112" }) })).status).toBe(400);
  });
});

describe("staff", () => {
  it("is the owner plus the coaches the owner accepts", async () => {
    const owner = await api.user("mestre");
    const coach = await api.user("professor");
    const other = await api.user("curioso");
    const a = await api.approvedAcademy(owner.cookie);
    expect(a).toMatchObject({ slug: "tatame-centro", country: "PT" });
    const base = `/academies/${a.id}`;
    const latest = async (cookie: string) => (await api.call("GET", "/me/notifications", { cookie })).data[0];

    // Asking to join opens nothing until the owner accepts.
    expect((await api.call("POST", `${base}/join`, { cookie: coach.cookie })).status).toBe(204);
    expect((await api.call("GET", `${base}/students`, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("GET", `${base}/staff`, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("GET", base, { cookie: coach.cookie })).data.membership).toEqual({ role: "coach", status: "pending" });
    expect(await latest(owner.cookie)).toMatchObject({ type: "membership_request", targetId: a.id });
    const asked = await api.call("GET", `${base}/staff`, { cookie: owner.cookie });
    expect(asked.data.map((m: { name: string; role: string; status: string }) => [m.name, m.role, m.status])).toEqual([
      ["mestre", "owner", "active"],
      ["professor", "coach", "pending"],
    ]);

    // Only the owner accepts.
    await api.call("POST", `${base}/join`, { cookie: other.cookie });
    expect((await api.call("PUT", `${base}/staff/${other.id}`, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("PUT", `${base}/staff/${coach.id}`, { cookie: owner.cookie })).status).toBe(204);
    expect(await latest(coach.cookie)).toMatchObject({ type: "membership_approved", targetId: a.id });
    expect((await api.call("GET", `${base}/students`, { cookie: coach.cookie })).status).toBe(200);
    expect((await api.call("GET", "/me", { cookie: coach.cookie })).data.memberships).toEqual([expect.objectContaining({ role: "coach", status: "active" })]);
    // A coach sees the team, not who is waiting; and never accepts anyone.
    const team = await api.call("GET", `${base}/staff`, { cookie: coach.cookie });
    expect(team.data.map((m: { name: string }) => m.name)).toEqual(["mestre", "professor"]);
    expect((await api.call("PUT", `${base}/staff/${other.id}`, { cookie: coach.cookie })).status).toBe(403);

    // Declining, removing and leaving. The owner stays.
    expect((await api.call("DELETE", `${base}/staff/${other.id}`, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("DELETE", `${base}/staff/${other.id}`, { cookie: owner.cookie })).status).toBe(204);
    expect(await latest(other.cookie)).toMatchObject({ type: "membership_rejected" });
    expect((await api.call("DELETE", `${base}/staff/${owner.id}`, { cookie: owner.cookie })).status).toBe(403);
    expect((await api.call("DELETE", `${base}/staff/${coach.id}`, { cookie: coach.cookie })).status).toBe(204);
    expect((await api.call("GET", `${base}/students`, { cookie: coach.cookie })).status).toBe(403);
  });

  it("opens nothing to an account from when students signed in", async () => {
    const owner = await api.user("mestre_antigo");
    const pupil = await api.user("aluno_antigo");
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Antiga", instagram: "antiga" });
    await api.db.insert(s.academyMembers).values({ academyId: a.id, userId: pupil.id, role: "student", status: "active" });
    const base = `/academies/${a.id}`;

    for (const path of ["students", "staff", "classes", "ranking", "inactive", "attendance/pending", "attendance/today", "events", "medals", "billing", "plans", "finance"]) {
      expect([path, (await api.call("GET", `${base}/${path}`, { cookie: pupil.cookie })).status]).toEqual([path, 403]);
    }
    expect((await api.call("GET", "/me", { cookie: pupil.cookie })).data.memberships).toEqual([]);
    expect((await api.call("GET", base, { cookie: pupil.cookie })).data.membership).toBeNull();

    // They can still ask to join the staff, like anyone else.
    expect((await api.call("POST", `${base}/join`, { cookie: pupil.cookie })).status).toBe(204);
    expect((await api.call("GET", base, { cookie: pupil.cookie })).data.membership).toEqual({ role: "coach", status: "pending" });
    expect((await api.call("GET", `${base}/students`, { cookie: pupil.cookie })).status).toBe(403);
  });
});

describe("academy verification", () => {
  it("keeps a new academy hidden until an admin approves it", async () => {
    const owner = await api.user("donaverif");
    const other = await api.user("outroverif");
    const adm = await api.user("admin").catch(() => null);
    const adminCookie = adm?.cookie ?? (await api.signIn("admin@example.com"));

    // Incomplete registrations are refused.
    expect((await api.call("POST", "/academies", { cookie: owner.cookie, json: { name: "Só Nome" } })).status).toBe(400);
    expect((await api.call("POST", "/academies", { cookie: owner.cookie, json: academyBody({ instagram: "", name: "Sem Canal" }) })).status).toBe(400);

    const a = await api.call("POST", "/academies", { cookie: owner.cookie, json: academyBody({ name: "Academia Verificada" }) });
    expect(a.status).toBe(201);
    expect(a.data).toMatchObject({ status: "pending", instagram: "tatamecentro", country: "PT" });
    const id = a.data.id;

    // One open registration per person.
    expect((await api.call("POST", "/academies", { cookie: owner.cookie, json: academyBody({ name: "Segunda" }) })).status).toBe(409);

    // Hidden from search and from other accounts, and not usable yet, not even by its owner.
    const search = await api.call("GET", "/academies?q=Verificada", { cookie: other.cookie });
    expect(search.data).toHaveLength(0);
    expect((await api.call("GET", `/academies/${id}`, { cookie: other.cookie })).status).toBe(404);
    expect((await api.call("POST", `/academies/${id}/join`, { cookie: other.cookie })).status).toBe(404);
    expect((await api.call("POST", `/academies/${id}/students`, { cookie: owner.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0 } })).status).toBe(403);

    // The owner follows the review.
    const own = await api.call("GET", `/academies/${id}`, { cookie: owner.cookie });
    expect(own.data).toMatchObject({ status: "pending", membership: { role: "owner" }, registration: { requesterRole: "owner" } });

    // Only admins reach the panel.
    expect((await api.call("GET", "/admin/academies", { cookie: owner.cookie })).status).toBe(403);
    expect((await api.call("GET", "/me", { cookie: owner.cookie })).data.admin).toBeNull();
    const me = await api.call("GET", "/me", { cookie: adminCookie });
    expect(me.data.admin.pendingAcademies).toBeGreaterThanOrEqual(1);
    const notes = await api.call("GET", "/me/notifications", { cookie: adminCookie });
    expect(notes.data.some((n: { type: string; targetId: string }) => n.type === "academy_submitted" && n.targetId === id)).toBe(true);

    const queue = await api.call("GET", "/admin/academies?status=pending", { cookie: adminCookie });
    expect(queue.data.map((q: { id: string }) => q.id)).toContain(id);
    const detail = await api.call("GET", `/admin/academies/${id}`, { cookie: adminCookie });
    expect(detail.data).toMatchObject({ phone: "+351 210 000 000", requester: { email: "donaverif@example.com" } });
    // "Tatame Centro" (earlier test) uses the same Instagram handle, so it shows up as a possible duplicate.
    expect(detail.data.similar).toContainEqual(expect.objectContaining({ name: "Tatame Centro" }));

    // Rejection needs a reason; the owner corrects and resubmits.
    expect((await api.call("POST", `/admin/academies/${id}/review`, { cookie: adminCookie, json: { decision: "reject" } })).status).toBe(400);
    expect((await api.call("POST", `/admin/academies/${id}/review`, { cookie: adminCookie, json: { decision: "reject", note: "O Instagram não mostra você." } })).status).toBe(204);
    const rejected = await api.call("GET", `/academies/${id}`, { cookie: owner.cookie });
    expect(rejected.data).toMatchObject({ status: "rejected", registration: { reviewNote: "O Instagram não mostra você." } });
    const ownerNotes = await api.call("GET", "/me/notifications", { cookie: owner.cookie });
    expect(ownerNotes.data[0].type).toBe("academy_rejected");

    expect((await api.call("PUT", `/academies/${id}`, { cookie: other.cookie, json: academyBody() })).status).toBe(404);
    const resent = await api.call("PUT", `/academies/${id}`, { cookie: owner.cookie, json: academyBody({ name: "Academia Verificada", website: "https://verificada.pt" }) });
    expect(resent.data).toMatchObject({ status: "pending", reviewNote: null });

    expect((await api.call("POST", `/admin/academies/${id}/review`, { cookie: adminCookie, json: { decision: "approve" } })).status).toBe(204);
    expect((await api.call("POST", `/admin/academies/${id}/review`, { cookie: adminCookie, json: { decision: "reject", note: "de novo" } })).status).toBe(409);

    // Approved: searchable, open to coaches asking to join, and ready for the owner to use.
    expect((await api.call("GET", "/academies?q=Verificada", { cookie: other.cookie })).data).toEqual([expect.objectContaining({ id, studentCount: 0 })]);
    expect((await api.call("POST", `/academies/${id}/join`, { cookie: other.cookie })).status).toBe(204);
    expect((await api.call("POST", `/academies/${id}/students`, { cookie: owner.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0 } })).status).toBe(201);
    expect((await api.call("GET", "/academies?q=Verificada", { cookie: other.cookie })).data[0].studentCount).toBe(1);
    expect((await api.call("PUT", `/academies/${id}`, { cookie: owner.cookie, json: academyBody() })).status).toBe(409);
  });
});

describe("students", () => {
  it("are records kept by the staff; only the owner erases one", async () => {
    const owner = await api.user("mestre_fichas");
    const outsider = await api.user("fora_fichas");
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Fichas", instagram: "fichas" });
    const coach = await coachOf(a.id, owner.cookie, "coach_fichas");
    const rival = await api.user("mestre_rival");
    const b = await api.approvedAcademy(rival.cookie, { name: "Academia Rival", instagram: "rival" });
    const base = `/academies/${a.id}/students`;

    expect((await api.call("POST", base, { cookie: outsider.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0 } })).status).toBe(403);
    expect((await api.call("POST", base, { cookie: coach.cookie, json: { name: "A", belt: "white", stripes: 0 } })).status).toBe(400);
    expect((await api.call("POST", base, { cookie: coach.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0, phone: "liga-me" } })).status).toBe(400);
    // Contacts, the day they started and notes are optional; what is given is checked.
    const contacts = { email: "marta@example.com", emergencyName: "  Marta Lima ", emergencyPhone: "+351 911 111 111", joinedOn: "2024-03-01", notes: "Treina só às terças" };
    for (const bad of [{ email: "marta@" }, { emergencyPhone: "liga-me" }, { joinedOn: "março" }, { notes: "x".repeat(501) }])
      expect((await api.call("POST", base, { cookie: coach.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0, ...bad } })).status).toBe(400);
    const ana = await api.call("POST", base, { cookie: coach.cookie, json: { name: "Ana Lima", belt: "grey", stripes: 2, birthDate: "2016-05-04", phone: "+351 912 345 678", ...contacts } });
    expect(ana.status).toBe(201);
    expect(ana.data).toMatchObject({ name: "Ana Lima", belt: "grey", stripes: 2, birthDate: "2016-05-04", phone: "+351 912 345 678", active: true, ...contacts, emergencyName: "Marta Lima" });
    // The form sends empty fields as "".
    const empty = { birthDate: "", phone: "", email: "", emergencyName: " ", emergencyPhone: "", joinedOn: "", notes: "" };
    const rui = await api.call("POST", base, { cookie: owner.cookie, json: { name: "Rui Paz", belt: "white", stripes: 4, ...empty } });
    expect(rui.data).toMatchObject({ birthDate: null, phone: null, email: null, emergencyName: null, emergencyPhone: null, joinedOn: null, notes: null });

    const list = await api.call("GET", base, { cookie: coach.cookie });
    expect(list.data.map((x: { name: string; attendance30d: number }) => [x.name, x.attendance30d])).toEqual([["Ana Lima", 0], ["Rui Paz", 0]]);
    // Fees are the owner's business: the record the staff share says nothing about them.
    expect(list.data[0]).not.toHaveProperty("planId");

    // Someone who leaves is marked inactive; the record stays.
    const left = await api.call("PUT", `${base}/${ana.data.id}`, { cookie: coach.cookie, json: { name: "Ana Lima", belt: "grey", stripes: 3, active: false } });
    // Saving writes the whole record: what the form no longer carries is cleared.
    expect(left.data).toMatchObject({ stripes: 3, active: false, phone: null, email: null, emergencyName: null, emergencyPhone: null, joinedOn: null, notes: null });

    // A graduation updates the belt on the record; one from the past, added later, does not.
    const path = `${base}/${rui.data.id}`;
    const today = new Date().toISOString().slice(0, 10);
    expect((await api.call("POST", `${path}/promotions`, { cookie: outsider.cookie, json: { belt: "blue", stripes: 0, promotedOn: today } })).status).toBe(403);
    const blue = await api.call("POST", `${path}/promotions`, { cookie: coach.cookie, json: { belt: "blue", stripes: 0, promotedOn: today } });
    expect(blue.status).toBe(201);
    await api.call("POST", `${path}/promotions`, { cookie: coach.cookie, json: { belt: "white", stripes: 4, promotedOn: "2024-01-10" } });
    const detail = await api.call("GET", path, { cookie: owner.cookie });
    expect(detail.data).toMatchObject({ name: "Rui Paz", belt: "blue", stripes: 0 });
    expect(detail.data.promotions.map((p: { belt: string; promotedOn: string }) => [p.belt, p.promotedOn])).toEqual([["blue", today], ["white", "2024-01-10"]]);
    // Taking back a graduation recorded by mistake puts the record back on the one before it...
    expect((await api.call("DELETE", `${path}/promotions/${blue.data.id}`, { cookie: coach.cookie })).status).toBe(204);
    const back = (await api.call("GET", path, { cookie: owner.cookie })).data;
    expect(back).toMatchObject({ belt: "white", stripes: 4 });
    expect(back.promotions).toHaveLength(1);
    // ...but a belt set by hand on the record is left alone.
    const old = await api.call("POST", `${path}/promotions`, { cookie: coach.cookie, json: { belt: "white", stripes: 2, promotedOn: "2023-05-01" } });
    await api.call("PUT", path, { cookie: coach.cookie, json: { name: "Rui Paz", belt: "purple", stripes: 1 } });
    await api.call("DELETE", `${path}/promotions/${old.data.id}`, { cookie: coach.cookie });
    expect((await api.call("GET", path, { cookie: owner.cookie })).data).toMatchObject({ belt: "purple", stripes: 1 });

    // Another academy's staff never reach these records, not even by id.
    expect((await api.call("GET", `/academies/${b.id}/students/${rui.data.id}`, { cookie: rival.cookie })).status).toBe(404);
    expect((await api.call("PUT", `/academies/${b.id}/students/${rui.data.id}`, { cookie: rival.cookie, json: { name: "Meu Agora", belt: "white", stripes: 0 } })).status).toBe(404);
    expect((await api.call("GET", path, { cookie: rival.cookie })).status).toBe(403);

    expect((await api.call("DELETE", path, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("DELETE", path, { cookie: owner.cookie })).status).toBe(204);
    expect((await api.call("GET", base, { cookie: owner.cookie })).data).toHaveLength(1);
    expect(await api.db.select().from(s.studentPromotions).where(eq(s.studentPromotions.studentId, rui.data.id))).toHaveLength(0);
  });

  it("show the classes a student came to and missed, and the events with their results", async () => {
    const owner = await api.user("mestre_historico");
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Histórico", instagram: "historico" });
    const coach = await coachOf(a.id, owner.cookie, "coach_historico");
    const base = `/academies/${a.id}`;
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    const student = async (name: string, joinedOn?: string) => (await api.call("POST", `${base}/students`, { cookie: coach.cookie, json: { name, belt: "white", stripes: 0, joinedOn } })).data.id as string;
    const ana = await student("Ana Lima", day(30));
    const bia = await student("Bia Reis");
    const klass = async (title: string) => (await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: { weekday: 1, startTime: "19:00", durationMin: 60, title, kind: "gi" } })).data.id as string;
    const gi = await klass("Gi");
    const nogi = await klass("No-gi");
    const detail = async () => (await api.call("GET", `${base}/students/${ana}`, { cookie: coach.cookie })).data;
    expect(await detail()).toMatchObject({ attendance: { weeks: 8, total: 0, last: null, sessions: [] }, events: [] });

    // The dates are written straight to the tables: the API only takes a roll call for a recent date.
    const present = (classId: string, studentId: string, ago: number) => api.db.insert(s.studentAttendance).values({ classId, studentId, date: day(ago) });
    await present(gi, ana, 3);
    await present(gi, bia, 3);
    await present(gi, bia, 10); // roll called, Ana was not there
    await api.db.insert(s.classOccurrences).values({ classId: gi, date: day(17) }); // a roll saved with nobody on it
    await api.db.insert(s.classOccurrences).values({ classId: gi, date: day(24), cancelled: true }); // no class that day
    await present(gi, bia, 40); // before Ana joined
    await present(gi, ana, 70); // more than eight weeks back: counted, not listed
    await present(nogi, bia, 4); // a class Ana does not come to
    const sessions = async () => (await detail()).attendance.sessions.map((x: { date: string; title: string; present: boolean }) => [x.date, x.title, x.present]);
    expect((await detail()).attendance).toMatchObject({ total: 2, last: day(3) });
    expect(await sessions()).toEqual([[day(3), "Gi", true], [day(10), "Gi", false], [day(17), "Gi", false]]);
    // After she left, the classes are no longer hers to miss.
    await api.db.update(s.students).set({ active: false, leftOn: day(12) }).where(eq(s.students.id, ana));
    expect(await sessions()).toEqual([[day(3), "Gi", true], [day(17), "Gi", false]]);

    // Every event she was listed in, latest first, with the division and the result.
    const event = async (kind: string, title: string, ago: number) =>
      (await api.call("POST", `${base}/events`, { cookie: owner.cookie, json: { kind, title, startsAt: new Date(Date.now() - ago * 86_400_000).toISOString() } })).data.id as string;
    const open = await event("competition", "Porto Open", 20);
    const seminar = await event("seminar", "Seminário", 5);
    await event("competition", "Sem a Ana", 2);
    await api.call("PUT", `${base}/events/${open}/attendees/${ana}`, { cookie: coach.cookie, json: { category: "Adulto branca leve" } });
    await api.call("PUT", `${base}/events/${seminar}/attendees/${ana}`, { cookie: coach.cookie, json: {} });
    expect((await api.call("PUT", `${base}/events/${open}/results/${ana}`, { cookie: coach.cookie, json: { result: "gold" } })).status).toBe(204);
    expect((await detail()).events.map((e: { title: string; kind: string; category: string | null; result: string | null }) => [e.title, e.kind, e.category, e.result])).toEqual([
      ["Seminário", "seminar", null, null],
      ["Porto Open", "competition", "Adulto branca leve", "gold"],
    ]);

    // Fees stay with the owner: the record a coach opens says nothing about them.
    const opened = await detail();
    for (const key of ["planId", "payments", "plan"]) expect(opened).not.toHaveProperty(key);
    expect((await api.call("GET", `${base}/students/${ana}/payments`, { cookie: coach.cookie })).status).toBe(403);
    expect((await api.call("GET", `${base}/students/${ana}/payments`, { cookie: owner.cookie })).status).toBe(200);
  });

  it("keep health data and measurements only with the student's consent", async () => {
    const owner = await api.user("mestre_saude");
    const outsider = await api.user("fora_saude");
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Saúde", instagram: "saude" });
    const coach = await coachOf(a.id, owner.cookie, "coach_saude");
    const base = `/academies/${a.id}/students`;
    const today = new Date().toISOString().slice(0, 10);
    const record = { name: "Ana Lima", belt: "white", stripes: 0 };

    // Without the consent, what is typed about health is not kept, and nothing is measured.
    const ana = await api.call("POST", base, { cookie: coach.cookie, json: { ...record, healthNotes: "Asma" } });
    expect(ana.data).toMatchObject({ healthConsentOn: null, healthNotes: null });
    const path = `${base}/${ana.data.id}`;
    expect((await api.call("POST", `${path}/measurements`, { cookie: coach.cookie, json: { measuredOn: today, weightKg: 70 } })).status).toBe(409);

    // With it, the record keeps the day it was given, and saving again does not move that day.
    await api.db.update(s.students).set({ healthConsentOn: "2026-01-05" }).where(eq(s.students.id, ana.data.id));
    const agreed = await api.call("PUT", path, { cookie: coach.cookie, json: { ...record, healthConsent: true, healthNotes: " Asma; joelho direito operado " } });
    expect(agreed.data).toMatchObject({ healthConsentOn: "2026-01-05", healthNotes: "Asma; joelho direito operado" });
    const bia = await api.call("POST", base, { cookie: owner.cookie, json: { name: "Bia Reis", belt: "blue", stripes: 1, healthConsent: true, healthNotes: "" } });
    expect(bia.data).toMatchObject({ healthConsentOn: today, healthNotes: null });
    // The list of everyone carries no health data: it comes only with the record opened.
    const listed = (await api.call("GET", base, { cookie: coach.cookie })).data[0];
    expect(listed).not.toHaveProperty("healthNotes");
    expect(listed).not.toHaveProperty("healthConsentOn");

    // A day's measures: at least one, each within what a person can measure, kept with one decimal.
    for (const bad of [{}, { weightKg: 5 }, { heightCm: 300 }, { fatPct: 90 }, { weightKg: "70" }, { measuredOn: "ontem", weightKg: 70 }])
      expect((await api.call("POST", `${path}/measurements`, { cookie: coach.cookie, json: { measuredOn: today, ...bad } })).status).toBe(400);
    expect((await api.call("POST", `${path}/measurements`, { cookie: outsider.cookie, json: { measuredOn: today, weightKg: 70 } })).status).toBe(403);
    const first = await api.call("POST", `${path}/measurements`, { cookie: coach.cookie, json: { measuredOn: "2026-02-01", weightKg: 82.44, heightCm: 178, muscleKg: 35.06, fatPct: 21.5 } });
    expect(first.status).toBe(201);
    expect(first.data).toMatchObject({ measuredOn: "2026-02-01", weightKg: 82.4, heightCm: 178, muscleKg: 35.1, fatPct: 21.5 });
    await api.call("POST", `${path}/measurements`, { cookie: owner.cookie, json: { measuredOn: "2026-04-01", weightKg: 80, heightCm: null } });
    const other = await api.call("POST", `${base}/${bia.data.id}/measurements`, { cookie: coach.cookie, json: { measuredOn: today, weightKg: 58 } });
    const measured = (await api.call("GET", path, { cookie: coach.cookie })).data;
    expect(measured.measurements.map((m: { measuredOn: string; weightKg: number; heightCm: number | null }) => [m.measuredOn, m.weightKg, m.heightCm])).toEqual([["2026-04-01", 80, null], ["2026-02-01", 82.4, 178]]);

    // One taken by mistake is deleted, through its own student only.
    expect((await api.call("DELETE", `${path}/measurements/${other.data.id}`, { cookie: coach.cookie })).status).toBe(204);
    expect((await api.call("GET", `${base}/${bia.data.id}`, { cookie: coach.cookie })).data.measurements).toHaveLength(1);
    expect((await api.call("DELETE", `${path}/measurements/${first.data.id}`, { cookie: coach.cookie })).status).toBe(204);
    expect((await api.call("GET", path, { cookie: coach.cookie })).data.measurements).toHaveLength(1);

    // Consent taken back: the health notes and the measurements go; another student's stay.
    const back = await api.call("PUT", path, { cookie: coach.cookie, json: { ...record, healthConsent: false, healthNotes: "Asma" } });
    expect(back.data).toMatchObject({ healthConsentOn: null, healthNotes: null });
    expect(await api.db.select().from(s.studentMeasurements).where(eq(s.studentMeasurements.studentId, ana.data.id))).toHaveLength(0);
    expect(await api.db.select().from(s.studentMeasurements).where(eq(s.studentMeasurements.studentId, bia.data.id))).toHaveLength(1);
    // Erasing a record takes its measurements with it.
    expect((await api.call("DELETE", `${base}/${bia.data.id}`, { cookie: owner.cookie })).status).toBe(204);
    expect(await api.db.select().from(s.studentMeasurements)).toHaveLength(0);
  });
});

describe("timetable and roll call", () => {
  it("is the staff's; a roll call marks the academy's own students", async () => {
    const owner = await api.user("mestrechamada");
    const outsider = await api.user("forachamada");
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Chamada", instagram: "chamada" });
    const base = `/academies/${a.id}`;
    const student = async (academy: string, cookie: string, name: string) =>
      (await api.call("POST", `/academies/${academy}/students`, { cookie, json: { name, belt: "white", stripes: 0 } })).data.id as string;
    const ana = await student(a.id, owner.cookie, "Ana Lima");
    const rui = await student(a.id, owner.cookie, "Rui Paz");
    const rival = await api.user("rivalchamada");
    const b = await api.approvedAcademy(rival.cookie, { name: "Academia Vizinha", instagram: "vizinha" });
    const stranger = await student(b.id, rival.cookie, "De Fora");

    const gi = { weekday: 1, startTime: "19:00", durationMin: 90, title: "Gi todos os níveis", kind: "gi" };
    expect((await api.call("POST", `${base}/classes`, { cookie: outsider.cookie, json: gi })).status).toBe(403);
    expect((await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: { ...gi, startTime: "25:00" } })).status).toBe(400);
    const k = await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: gi });
    expect(k.status).toBe(201);
    await api.call("POST", `${base}/classes`, { cookie: owner.cookie, json: { ...gi, weekday: 6, startTime: "10:00", title: "Open mat", kind: "open_mat" } });
    expect((await api.call("GET", `${base}/classes`, { cookie: outsider.cookie })).status).toBe(403);
    const list = await api.call("GET", `${base}/classes`, { cookie: owner.cookie });
    expect(list.data.map((x: { title: string }) => x.title)).toEqual(["Gi todos os níveis", "Open mat"]);

    // Last Monday (or today, if it is Monday).
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const monday = d.toISOString().slice(0, 10);
    const tuesday = new Date(d.getTime() + 86_400_000).toISOString().slice(0, 10);
    const weekBefore = new Date(d.getTime() - 7 * 86_400_000).toISOString().slice(0, 10);
    const path = `${base}/classes/${k.data.id}/attendance`;
    const pending = async () => (await api.call("GET", `${base}/attendance/pending?tz=UTC`, { cookie: owner.cookie })).data;
    const marks = async (date: string) =>
      (await api.call("GET", `${path}?date=${date}&tz=UTC`, { cookie: owner.cookie })).data.students.map((x: { name: string; present: boolean }) => [x.name, x.present]);

    expect((await api.call("GET", `${path}?date=${monday}&tz=UTC`, { cookie: outsider.cookie })).status).toBe(403);
    expect(await marks(monday)).toEqual([["Ana Lima", false], ["Rui Paz", false]]);

    // A class added to the timetable today did not happen before today.
    const mondayIsToday = monday === new Date().toISOString().slice(0, 10);
    if (!mondayIsToday) expect(await pending()).toEqual([]);
    await api.db.update(s.academyClasses).set({ createdAt: new Date(Date.now() - 30 * 86_400_000) }).where(eq(s.academyClasses.academyId, a.id));
    const todo = (await pending()).filter((p: { class: { id: string } }) => p.class.id === k.data.id);
    // Before 19:00 UTC on a Monday, today's class has not started yet.
    if (!mondayIsToday) expect(todo).toEqual([expect.objectContaining({ date: monday })]);
    expect((await api.call("GET", `${base}/attendance/pending?tz=UTC`, { cookie: outsider.cookie })).status).toBe(403);

    expect((await api.call("PUT", path, { cookie: owner.cookie, json: { date: tuesday, studentIds: [ana] } })).status).toBe(400);
    expect((await api.call("PUT", path, { cookie: owner.cookie, json: { date: monday, studentIds: [stranger] } })).status).toBe(400);
    expect((await api.call("PUT", path, { cookie: outsider.cookie, json: { date: monday, studentIds: [ana] } })).status).toBe(403);
    const saved = await api.call("PUT", path, { cookie: owner.cookie, json: { date: monday, studentIds: [ana, rui, ana], topic: "Raspagem de gancho" } });
    expect(saved.data).toEqual({ present: 2 });
    expect((await pending()).filter((p: { class: { id: string } }) => p.class.id === k.data.id)).toEqual([]);

    // Saving again takes off only who was un-ticked: a name the sheet does not mention stays (tests/kiosk.test.ts).
    await api.call("PUT", path, { cookie: owner.cookie, json: { date: monday, studentIds: [ana], topic: "Raspagem de gancho" } });
    expect(await marks(monday)).toEqual([["Ana Lima", true], ["Rui Paz", true]]);
    await api.call("PUT", path, { cookie: owner.cookie, json: { date: monday, studentIds: [ana], untickedIds: [rui], topic: "Raspagem de gancho" } });
    expect(await marks(monday)).toEqual([["Ana Lima", true], ["Rui Paz", false]]);
    expect((await api.call("GET", `${path}?date=${monday}&tz=UTC`, { cookie: owner.cookie })).data).toMatchObject({ topic: "Raspagem de gancho", cancelled: false });
    // A roll call with nobody present is still a roll call taken.
    await api.call("PUT", path, { cookie: owner.cookie, json: { date: weekBefore, studentIds: [] } });
    expect((await pending()).some((p: { date: string; class: { id: string } }) => p.class.id === k.data.id && p.date === weekBefore)).toBe(false);

    // Someone who left stays on the sheets they were marked on, and off the others.
    await api.call("PUT", `${base}/students/${ana}`, { cookie: owner.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0, active: false } });
    expect(await marks(monday)).toEqual([["Ana Lima", true], ["Rui Paz", false]]);
    expect(await marks(weekBefore)).toEqual([["Rui Paz", false]]);

    // Archiving hides the class but keeps the history.
    const counts = async () => (await api.call("GET", `${base}/students`, { cookie: owner.cookie })).data.map((x: { name: string; attendance30d: number }) => [x.name, x.attendance30d]);
    expect(await counts()).toEqual([["Ana Lima", 1], ["Rui Paz", 0]]);
    expect((await api.call("DELETE", `${base}/classes/${k.data.id}`, { cookie: owner.cookie })).status).toBe(204);
    expect((await api.call("GET", `${base}/classes`, { cookie: owner.cookie })).data).toHaveLength(1);
    expect(await counts()).toEqual([["Ana Lima", 1], ["Rui Paz", 0]]);

    // Who came today: each student once, whatever the classes; other days stay out.
    const today = new Date().toISOString().slice(0, 10);
    await api.db.insert(s.studentAttendance).values([k.data.id, list.data[1].id].map((classId: string) => ({ classId, date: today, studentId: rui }))).onConflictDoNothing();
    const here = await api.call("GET", `${base}/attendance/today?tz=UTC`, { cookie: owner.cookie });
    expect(here.data.map((x: { name: string }) => x.name)).toEqual(mondayIsToday ? ["Ana Lima", "Rui Paz"] : ["Rui Paz"]);
    expect(here.data.at(-1)).toEqual({ id: rui, name: "Rui Paz", belt: "white", stripes: 0 });
    expect((await api.call("GET", `${base}/attendance/today?tz=UTC`, { cookie: outsider.cookie })).status).toBe(403);
  });
});

describe("account", () => {
  it("exports data and deletes everything", async () => {
    const a = await api.user("saindo");
    // Training entries and comments from when the app was a shared diary are still the person's data.
    const [logged] = await api.db.insert(s.sessions).values({ userId: a.id, kind: "gi", startedAt: new Date(), durationMin: 60, visibility: "private" }).returning();
    await api.db.insert(s.comments).values({ sessionId: logged.id, userId: a.id, body: "meu" });

    const exp = await api.call("GET", "/me/export", { cookie: a.cookie });
    expect(exp.data.sessions).toHaveLength(1);
    expect(exp.data.comments).toHaveLength(1);
    expect(exp.data.studentRecords).toEqual([]);

    expect((await api.call("DELETE", "/me", { cookie: a.cookie })).status).toBe(204);
    expect(await api.db.select().from(s.sessions).where(eq(s.sessions.userId, a.id))).toHaveLength(0);
    expect(await api.db.select().from(s.comments).where(eq(s.comments.userId, a.id))).toHaveLength(0);
    expect((await api.call("GET", "/me", { cookie: a.cookie })).status).toBe(401);
  });
});

describe("account of someone on the staff", () => {
  it("is deleted without taking the academy's records with it", async () => {
    const owner = await api.user("dona_fica");
    const a = await api.approvedAcademy(owner.cookie, { name: "Academia Fica", instagram: "fica" });
    const coach = await coachOf(a.id, owner.cookie, "coach_sai");
    const base = `/academies/${a.id}`;
    const today = new Date().toISOString().slice(0, 10);
    const weekday = ((new Date().getUTCDay() + 6) % 7) + 1;

    // Everything here was recorded by the coach.
    const ana = (await api.call("POST", `${base}/students`, { cookie: coach.cookie, json: { name: "Ana Lima", belt: "white", stripes: 0 } })).data.id;
    const k = await api.call("POST", `${base}/classes`, { cookie: coach.cookie, json: { weekday, startTime: "00:00", durationMin: 60, title: "Gi", kind: "gi" } });
    await api.call("PUT", `${base}/classes/${k.data.id}/attendance`, { cookie: coach.cookie, json: { date: today, studentIds: [ana], topic: "Guarda" } });
    const e = await api.call("POST", `${base}/events`, { cookie: coach.cookie, json: { kind: "seminar", title: "Seminário", startsAt: new Date(Date.now() + 86_400_000).toISOString() } });
    await api.call("PUT", `${base}/events/${e.data.id}/attendees/${ana}`, { cookie: coach.cookie, json: {} });

    expect((await api.call("DELETE", "/me", { cookie: coach.cookie })).status).toBe(204);
    const sheet = await api.call("GET", `${base}/classes/${k.data.id}/attendance?date=${today}&tz=UTC`, { cookie: owner.cookie });
    expect(sheet.data).toMatchObject({ topic: "Guarda", students: [{ name: "Ana Lima", present: true }] });
    expect((await api.call("GET", `${base}/events/${e.data.id}`, { cookie: owner.cookie })).data).toMatchObject({ title: "Seminário", going: 1 });
    expect((await api.call("GET", `${base}/staff`, { cookie: owner.cookie })).data.map((m: { name: string }) => m.name)).toEqual(["dona_fica"]);
  });
});

describe("login codes", () => {
  it("rejects a wrong code", async () => {
    await api.call("POST", "/auth/email-otp/send-verification-otp", { json: { email: "errado@example.com", type: "sign-in" } });
    const res = await api.call("POST", "/auth/sign-in/email-otp", { json: { email: "errado@example.com", otp: "000000" } });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
