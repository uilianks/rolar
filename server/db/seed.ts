// Demo data for local testing: an approved academy run by a professor with a coach (the two accounts),
// a coach waiting to be accepted, and ~20 students on record: a weekly timetable with four weeks of
// roll calls (topics, a holiday, two days still to call), graduations, events and competitions with
// medals, fees (some late) and expenses for a year, two students who stopped coming and two who left. The professor also owns a
// second, small academy, to show that each one has its own students, classes and numbers.
// Re-running replaces the previous demo data (users "demo.*@example.com", academies "demo-*").
//   npm run db:seed                 (uses DATABASE_URL, like the API)
import { eq, inArray, like } from "drizzle-orm";

import type { Belt } from "../../src/shared/domain";
import { pt } from "../../src/shared/i18n/pt";
import { loadEnv } from "../env";
import { createDb } from "./client";
import * as s from "./schema";

const env = loadEnv();
if (env.NODE_ENV === "production" || /neon\.tech/.test(env.DATABASE_URL)) {
  throw new Error("O seed é só para bancos locais");
}

const email = (handle: string) => `demo.${handle}@example.com`;

type Account = { handle: string; name: string; belt: Belt; stripes: number; birthYear: number };
const PROFESSOR: Account = { handle: "professor", name: "Carlos Mendes", belt: "black", stripes: 2, birthYear: 1979 };
const COACH: Account = { handle: "coach", name: "Joana Ribeiro", belt: "brown", stripes: 3, birthYear: 1990 };
/** Asked to join the staff; waiting for the professor. */
const APPLICANT: Account = { handle: "henrique", name: "Henrique Pinto", belt: "purple", stripes: 1, birthYear: 1991 };
/** A student who signs in: the e-mail of this account is on the first student's record, so they read it. */
const STUDENT: Account = { handle: "aluno", name: "Miguel Costa", belt: "purple", stripes: 2, birthYear: 1994 };

/** `age` only for the kids; `perWeek` is how often they come. */
type Student = { name: string; belt: Belt; stripes: number; perWeek: number; age?: number };
const STUDENTS: Student[] = [
  { name: "Miguel Costa", belt: "purple", stripes: 2, perWeek: 4 },
  { name: "Inês Ferreira", belt: "blue", stripes: 4, perWeek: 4 },
  { name: "Tiago Almeida", belt: "blue", stripes: 1, perWeek: 3 },
  { name: "Beatriz Santos", belt: "white", stripes: 4, perWeek: 3 },
  { name: "Rui Carvalho", belt: "white", stripes: 2, perWeek: 2 },
  { name: "Sofia Pereira", belt: "purple", stripes: 0, perWeek: 3 },
  { name: "André Rodrigues", belt: "blue", stripes: 2, perWeek: 5 },
  { name: "Mariana Gomes", belt: "white", stripes: 1, perWeek: 2 },
  { name: "Pedro Martins", belt: "brown", stripes: 1, perWeek: 3 },
  { name: "Catarina Lopes", belt: "white", stripes: 0, perWeek: 1 },
  { name: "João Sousa", belt: "blue", stripes: 3, perWeek: 3 },
  { name: "Ana Oliveira", belt: "white", stripes: 3, perWeek: 4 },
  { name: "Diogo Fernandes", belt: "purple", stripes: 3, perWeek: 2 },
  { name: "Rita Marques", belt: "blue", stripes: 0, perWeek: 2 },
  { name: "Nuno Silva", belt: "white", stripes: 0, perWeek: 1 },
  { name: "Lucas Teixeira", belt: "orange", stripes: 1, perWeek: 3, age: 14 },
  { name: "Marta Correia", belt: "yellow_white", stripes: 2, perWeek: 2, age: 11 },
  { name: "Leonor Cardoso", belt: "blue", stripes: 1, perWeek: 3 },
  { name: "Gustavo Moreira", belt: "purple", stripes: 1, perWeek: 3 },
];
/** The students of the second academy ("Demo BJJ Porto"). */
const BRANCH_STUDENTS: Student[] = [
  { name: "Bruno Neves", belt: "blue", stripes: 1, perWeek: 3 },
  { name: "Carla Pinheiro", belt: "white", stripes: 3, perWeek: 3 },
  { name: "Hugo Antunes", belt: "white", stripes: 1, perWeek: 2 },
  { name: "Sara Vieira", belt: "purple", stripes: 0, perWeek: 3 },
  { name: "Vasco Ramos", belt: "white", stripes: 0, perWeek: 2 },
];
/** Stopped coming three weeks ago: they show up in "Alunos sumidos". */
const MISSING = new Set(["Catarina Lopes", "Nuno Silva"]);
/** Left the academy: inactive, history kept. */
const LEFT = new Set(["Leonor Cardoso", "Gustavo Moreira"]);
/** Fee situation this month (everyone else is up to date). */
const LATE = new Set(["Rui Carvalho", "João Sousa", "Rita Marques"]);
const DUE = new Set(["Mariana Gomes", "Ana Oliveira"]);
const SCHOLARSHIP = new Set(["Marta Correia"]);
const QUARTERLY = new Set(["Pedro Martins", "Diogo Fernandes", "Sofia Pereira"]);
const TOPICS = ["Raspagem de gancho", "Passagem toreando", "Defesa de mata-leão", "Triângulo da guarda fechada", "Saída de montada", "Leglocks: ashi garami", "Pegadas de lapela", "Kimura da meia-guarda"];

// Deterministic pseudo-random numbers, so every run looks the same.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const ymd = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;

async function main() {
  const handle = await createDb(env.DATABASE_URL);
  await handle.migrate();
  const db = handle.db;

  // Remove previous demo data (cascades to students, classes, events, fees…).
  await db.delete(s.academies).where(like(s.academies.slug, "demo-%"));
  await db.delete(s.user).where(like(s.user.email, "demo.%@example.com"));

  const now = Date.now();
  const daysAgo = (d: number, hour = 12) => {
    const t = new Date(now - d * 86_400_000);
    t.setHours(hour, 0, 0, 0);
    return t;
  };
  const daysAhead = (d: number, hour: number) => daysAgo(-d, hour);

  const accounts = [PROFESSOR, COACH, APPLICANT, STUDENT].map((p) => ({ ...p, id: crypto.randomUUID() }));
  const [professor, coach, applicant] = accounts;
  await db.insert(s.user).values(accounts.map((p) => ({ id: p.id, name: p.name, email: email(p.handle), emailVerified: true, createdAt: daysAgo(between(130, 400)) })));
  await db.insert(s.profiles).values(accounts.map((p) => ({ userId: p.id, username: `demo_${p.handle}`, name: p.name, birthYear: p.birthYear, belt: p.belt, stripes: p.stripes })));

  const [academy] = await db
    .insert(s.academies)
    .values({
      name: "Demo BJJ Lisboa",
      slug: "demo-bjj-lisboa",
      affiliation: "Independente",
      address: "Avenida da Liberdade 100",
      postalCode: "1250-096",
      city: "Lisboa",
      country: "PT",
      phone: "+351 210 000 000",
      email: "contacto@demobjj.example.com",
      website: "https://demobjj.example.com",
      instagram: "demobjj",
      createdBy: professor.id,
      status: "approved",
      requesterRole: "owner",
      proof: "Academia de demonstração criada pelo seed.",
      submittedAt: daysAgo(120),
      reviewedAt: daysAgo(119),
      trialsOpen: true,
      // Due a few days from now, so the demo always has fees "a vencer" next to the late ones.
      billingDueDay: Math.min(28, new Date(now).getDate() + 5),
    })
    .returning();
  await db.insert(s.academyMembers).values([
    { academyId: academy.id, userId: professor.id, role: "owner", status: "active", createdAt: daysAgo(119) },
    { academyId: academy.id, userId: coach.id, role: "coach", status: "active", createdAt: daysAgo(110) },
    { academyId: academy.id, userId: applicant.id, role: "coach", status: "pending", createdAt: daysAgo(1) },
  ]);
  await db.insert(s.notifications).values({ userId: professor.id, actorId: applicant.id, type: "membership_request", targetId: academy.id, createdAt: daysAgo(1) });

  // Fee plans, then the students on them.
  const [monthly, quarterly, junior, scholarship] = await db
    .insert(s.membershipPlans)
    .values([
      { academyId: academy.id, name: "Mensal adulto", priceCents: 4500, periodMonths: 1 },
      { academyId: academy.id, name: "Trimestral", priceCents: 12000, periodMonths: 3 },
      { academyId: academy.id, name: "Jovem (até 17)", priceCents: 3500, periodMonths: 1 },
      { academyId: academy.id, name: "Bolsa", priceCents: 0, periodMonths: 1 },
    ])
    .returning();
  const planOf = (p: Student) => (SCHOLARSHIP.has(p.name) ? scholarship : p.age ? junior : QUARTERLY.has(p.name) ? quarterly : monthly);
  const students = await db
    .insert(s.students)
    .values(
      STUDENTS.map((p, i) => ({
        academyId: academy.id,
        name: p.name,
        belt: p.belt,
        stripes: p.stripes,
        birthDate: p.age ? `${new Date(now).getFullYear() - p.age}-0${between(1, 9)}-1${between(0, 9)}` : null,
        // The 3rd in every four has no phone on record; kids carry a guardian's number.
        phone: i % 4 === 2 ? null : `+351 91${between(1000000, 9999999)}`,
        email: p.name === STUDENT.name ? email(STUDENT.handle) : i % 3 === 1 ? null : `${p.name.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").replace(" ", ".")}@example.com`,
        // Every kid has a guardian to call, and so do half of the adults.
        ...(p.age || i % 2 === 0 ? { emergencyName: `${pick(["Maria", "José", "Paula", "António"])} ${p.name.split(" ")[1]}`, emergencyPhone: `+351 96${between(1000000, 9999999)}` } : {}),
        notes: i === 1 ? "Treina só de manhã. Prefere avisos por e-mail." : null,
        // One in three agreed to health data being kept, from the day they joined.
        healthConsentOn: i % 3 === 0 ? ymd(daysAgo(340 - i * 17)) : null,
        healthNotes: i === 0 ? "Lesão antiga no joelho esquerdo: evitar chaves de perna. Alérgico a ibuprofeno." : null,
        planId: planOf(p).id,
        checkInCode: String(1000 + i * 37),
        active: !LEFT.has(p.name),
        leftOn: LEFT.has(p.name) ? ymd(daysAgo(14)) : null,
        // One after the other over the last eleven months: the owner's overview shows the academy growing.
        createdAt: daysAgo(340 - i * 17),
      })),
    )
    .returning({ id: s.students.id, name: s.students.name, createdAt: s.students.createdAt });
  const idOf = (name: string) => students.find((x) => x.name === name)!.id;

  // Those who agreed step on the scale every six weeks: adults lose a little fat and gain muscle, kids grow.
  const tenth = (n: number) => Math.round(n * 10) / 10;
  await db.insert(s.studentMeasurements).values(
    STUDENTS.flatMap((p, i) => {
      if (i % 3) return [];
      const since = 340 - i * 17;
      const height = p.age ? 108 + p.age * 4 : between(162, 188);
      const weight = p.age ? 16 + p.age * 3 : height - 100 + between(-6, 10);
      return Array.from({ length: Math.floor(since / 42) + 1 }, (_, n) => ({
        studentId: idOf(p.name),
        measuredOn: ymd(daysAgo(since - n * 42)),
        weightKg: tenth(weight + (p.age ? n * 0.6 : -n * 0.5) + between(-4, 4) / 10),
        // An adult's height is measured once; a kid's every time.
        heightCm: p.age ? tenth(height + n * 0.7) : n ? null : height,
        muscleKg: p.age ? null : tenth(weight * 0.42 + n * 0.25),
        fatPct: p.age ? null : tenth(22 - n * 0.6 + between(-3, 3) / 10),
      }));
    }),
  );

  // Weekly timetable (ISO weekdays) and roll calls for the past four weeks.
  const timetable = [
    ...[1, 3, 5].map((weekday) => ({ weekday, startTime: "07:00", durationMin: 60, title: "No-gi da manhã", kind: "nogi" as const })),
    ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, startTime: "19:00", durationMin: 90, title: "Gi todos os níveis", kind: "gi" as const })),
    ...[2, 4].map((weekday) => ({ weekday, startTime: "20:45", durationMin: 75, title: "Competição", kind: "competition" as const })),
    { weekday: 3, startTime: "18:00", durationMin: 60, title: "Iniciantes", kind: "gi" as const },
    { weekday: 6, startTime: "10:00", durationMin: 120, title: "Open mat", kind: "open_mat" as const },
  ];
  const classes = await db
    .insert(s.academyClasses)
    .values(timetable.map((k) => ({ ...k, academyId: academy.id, createdAt: daysAgo(100) })))
    .returning();
  // Trial classes asked for on the public page: two still to come, the rest already happened (one became a student).
  const classOn = (ahead: number) => {
    for (let d = ahead; ; d++) {
      const day = daysAgo(-d);
      const k = classes.find((x) => x.weekday === ((day.getDay() + 6) % 7) + 1);
      if (k) return { classId: k.id, date: ymd(day) };
    }
  };
  await db.insert(s.trialRequests).values(
    (
      [
        ["Bruno Tavares", "+351 934 100 201", 1, "pending", "Tenho 28 anos, nunca treinei."],
        ["Helena Matos", "934 100 202", 3, "pending", null],
        ["Vasco Reis", "+351 934 100 203", 2, "confirmed", "É para o meu filho de 12 anos."],
        ["Carla Nunes", "+351 934 100 204", -2, "came", null],
        ["Tomás Brito", "+351 934 100 205", -9, "missed", null],
        ["Ana Oliveira", "+351 934 100 206", -40, "joined", null],
      ] as const
    ).map(([name, phone, ahead, status, note]) => ({ academyId: academy.id, ...classOn(ahead), name, phone, note, status, studentId: status === "joined" ? idOf(name) : null, senderHash: "demo", createdAt: daysAgo(Math.max(1, 3 - ahead)) })),
  );

  const attendance: (typeof s.studentAttendance.$inferInsert)[] = [];
  for (let ago = 3; ago <= 28; ago++) {
    // The last two days are left for the demo's "roll calls to do".
    const day = daysAgo(ago);
    const date = ymd(day);
    for (const k of classes.filter((x) => x.weekday === ((day.getDay() + 6) % 7) + 1)) {
      for (const p of STUDENTS) {
        // Those who left were around until two weeks ago; the missing ones, until three.
        if ((LEFT.has(p.name) && ago < 14) || (MISSING.has(p.name) && ago < 21)) continue;
        if (rand() < p.perWeek / 8) attendance.push({ classId: k.id, date, studentId: idOf(p.name), createdAt: day });
      }
    }
  }
  for (let i = 0; i < attendance.length; i += 200) await db.insert(s.studentAttendance).values(attendance.slice(i, i + 200));

  // Topics for the roll calls taken, and last Monday's evening class cancelled for a holiday.
  const taken = [...new Set(attendance.map((x) => `${x.classId}|${x.date}`))];
  await db.insert(s.classOccurrences).values(
    taken.map((key) => {
      const [classId, date] = key.split("|");
      return { classId, date, topic: pick(TOPICS), updatedBy: professor.id };
    }),
  );
  const holiday = ymd(daysAgo(((new Date(now).getDay() + 6) % 7) + 7)); // Monday of last week
  const eveningMonday = classes.find((k) => k.weekday === 1 && k.startTime === "19:00")!;
  await db
    .insert(s.classOccurrences)
    .values({ classId: eveningMonday.id, date: holiday, cancelled: true, note: "Feriado", updatedBy: professor.id })
    .onConflictDoUpdate({ target: [s.classOccurrences.classId, s.classOccurrences.date], set: { cancelled: true, note: "Feriado", topic: null } });

  // Graduations on record: the belt each coloured belt holds, and a recent stripe or two.
  const ADULT: Belt[] = ["white", "blue", "purple", "brown", "black"];
  await db.insert(s.studentPromotions).values([
    ...STUDENTS.filter((p) => ADULT.indexOf(p.belt) > 0).map((p) => ({ studentId: idOf(p.name), belt: p.belt, stripes: 0, promotedOn: ymd(daysAgo(between(200, 700))) })),
    { studentId: idOf("André Rodrigues"), belt: "blue" as const, stripes: 2, promotedOn: ymd(daysAgo(20)) },
    { studentId: idOf("Beatriz Santos"), belt: "white" as const, stripes: 4, promotedOn: ymd(daysAgo(6)) },
  ]);

  // Events: an upcoming competition with athletes, a seminar, the graduation, and a past competition with medals.
  const [open, seminar, , regional] = await db
    .insert(s.academyEvents)
    .values([
      { academyId: academy.id, kind: "competition" as const, title: "Lisbon International Open", startsAt: daysAhead(23, 9), endsAt: daysAhead(24, 19), location: "Pavilhão Municipal de Odivelas", url: "https://smoothcomp.com/en/events/upcoming", signupUntil: ymd(daysAhead(16, 12)), description: "Pesagem no dia, 30 min antes da luta. Levem kimono branco e azul.", createdBy: professor.id },
      { academyId: academy.id, kind: "seminar" as const, title: "Seminário de passagem de guarda", startsAt: daysAhead(9, 10), endsAt: daysAhead(9, 13), location: "Na academia", description: "Com professor convidado. 25 € para alunos.", createdBy: coach.id },
      { academyId: academy.id, kind: "graduation" as const, title: "Exame de graduação", startsAt: daysAhead(16, 11), location: "Na academia", description: "Família e amigos são bem-vindos.", createdBy: professor.id },
      { academyId: academy.id, kind: "competition" as const, title: "Campeonato Regional de Lisboa", startsAt: daysAgo(12, 9), location: "Oeiras", url: "https://smoothcomp.com/en/events/upcoming", createdBy: professor.id },
    ])
    .returning({ id: s.academyEvents.id });
  const division = (name: string) => `Adulto · ${pt.belt[STUDENTS.find((p) => p.name === name)!.belt]} · ${pick(["-70 kg", "-76 kg", "-82 kg", "-88 kg"])}`;
  await db.insert(s.eventStudents).values([
    ...["Miguel Costa", "André Rodrigues", "Inês Ferreira", "Tiago Almeida", "Sofia Pereira"].map((n) => ({ eventId: open.id, studentId: idOf(n), category: division(n) })),
    ...["Miguel Costa", "Inês Ferreira", "Pedro Martins", "João Sousa", "Ana Oliveira", "Beatriz Santos", "Diogo Fernandes"].map((n) => ({ eventId: seminar.id, studentId: idOf(n) })),
    { eventId: regional.id, studentId: idOf("André Rodrigues"), category: "Adulto · Azul · -76 kg", result: "gold" as const },
    { eventId: regional.id, studentId: idOf("Inês Ferreira"), category: "Adulto · Azul · -64 kg", result: "silver" as const },
    { eventId: regional.id, studentId: idOf("Miguel Costa"), category: "Adulto · Roxa · -82 kg", result: "bronze" as const },
    { eventId: regional.id, studentId: idOf("Tiago Almeida"), category: "Adulto · Azul · -88 kg", result: "participated" as const },
    { eventId: regional.id, studentId: idOf("Pedro Martins"), category: "Master 1 · Marrom · -94 kg", result: "gold" as const },
  ]);

  // Payments up to this month: a few late, a few still due, one scholarship.
  const thisMonth = ymd(new Date(now)).slice(0, 7);
  const monthMinus = (n: number) => {
    const [y, m] = thisMonth.split("-").map(Number);
    const t = y * 12 + (m - 1) - n;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  };
  const payments: (typeof s.studentPayments.$inferInsert)[] = [];
  for (const p of STUDENTS) {
    const plan = planOf(p);
    if (plan.priceCents === 0) continue;
    // Months paid: up to this month, last month (due), or two months ago (late, and those who left).
    const lastPaid = LATE.has(p.name) || LEFT.has(p.name) ? monthMinus(2) : DUE.has(p.name) ? monthMinus(1) : thisMonth;
    const joined = ymd(students.find((x) => x.name === p.name)!.createdAt).slice(0, 7);
    // Counted back from this month, so a quarterly plan is paid now, three months ago, six…
    for (let back = 11 - (11 % plan.periodMonths); back >= 0; back -= plan.periodMonths) {
      const from = monthMinus(back);
      if (from < joined) continue;
      if (from > lastPaid) break;
      payments.push({
        academyId: academy.id,
        studentId: idOf(p.name),
        planId: plan.id,
        amountCents: plan.priceCents,
        method: pick(["mbway", "mbway", "cash", "transfer"] as const),
        paidOn: `${from}-0${between(1, 8)}`,
        coversFrom: from,
        months: plan.periodMonths,
        recordedBy: professor.id,
      });
    }
  }
  await db.insert(s.studentPayments).values(payments);
  await db.update(s.students).set({ planId: null }).where(eq(s.students.id, idOf("Nuno Silva"))); // one student without a plan
  // A membership on hold for two months, and a family: Pedro pays for his son and for a nephew who is late.
  await db.update(s.students).set({ frozenFrom: thisMonth, frozenUntil: monthMinus(-1) }).where(eq(s.students.id, idOf("Mariana Gomes")));
  await db.update(s.students).set({ payerId: idOf("Pedro Martins") }).where(inArray(s.students.id, [idOf("Lucas Teixeira"), idOf("Rui Carvalho")]));
  // The demo has four weeks of roll calls, so its rules ask for few classes: some students are ready for the next stripe.
  await db.update(s.academies).set({ graduationRules: { white: 12, blue: 16, purple: 20, brown: 24 } }).where(eq(s.academies.id, academy.id));

  // What the academy spends: three fixed costs and a few one-off ones. The first months close at a loss.
  await db.insert(s.academyExpenses).values(
    [
      { description: "Aluguel do espaço", category: "rent" as const, amountCents: 30000, spentOn: ymd(daysAgo(345)), monthly: true },
      { description: "Professora Joana", category: "payroll" as const, amountCents: 15000, spentOn: ymd(daysAgo(110)), monthly: true },
      { description: "Água, luz e internet", category: "utilities" as const, amountCents: 5000, spentOn: ymd(daysAgo(345)), monthly: true },
      { description: "Tatame novo", category: "equipment" as const, amountCents: 48000, spentOn: ymd(daysAgo(150)) },
      { description: "Filiação na federação", category: "taxes" as const, amountCents: 12000, spentOn: ymd(daysAgo(80)) },
      { description: "Anúncios no Instagram", category: "marketing" as const, amountCents: 6000, spentOn: ymd(daysAgo(40)) },
      { description: "Anúncios no Instagram", category: "marketing" as const, amountCents: 4500, spentOn: ymd(daysAgo(3)) },
      { description: "Produtos de limpeza", category: "other" as const, amountCents: 2800, spentOn: ymd(daysAgo(6)) },
    ].map((e) => ({ ...e, academyId: academy.id, recordedBy: professor.id })),
  );

  // A second, smaller academy of the same owner: each one has its own students, classes and numbers.
  const [branch] = await db
    .insert(s.academies)
    .values({ name: "Demo BJJ Porto", slug: "demo-bjj-porto", affiliation: "Independente", address: "Rua de Santa Catarina 200", city: "Porto", country: "PT", createdBy: professor.id, status: "approved", requesterRole: "owner", proof: "Academia de demonstração criada pelo seed.", submittedAt: daysAgo(60), reviewedAt: daysAgo(59) })
    .returning();
  await db.insert(s.academyMembers).values({ academyId: branch.id, userId: professor.id, role: "owner", status: "active", createdAt: daysAgo(59) });
  const branchStudents = await db
    .insert(s.students)
    .values(BRANCH_STUDENTS.map((p, i) => ({ academyId: branch.id, name: p.name, belt: p.belt, stripes: p.stripes, checkInCode: String(2000 + i * 53), createdAt: daysAgo(50) })))
    .returning({ id: s.students.id });
  const branchClasses = await db
    .insert(s.academyClasses)
    .values([1, 3, 5].map((weekday) => ({ academyId: branch.id, weekday, startTime: "18:30", durationMin: 90, title: "Gi todos os níveis", kind: "gi" as const, createdAt: daysAgo(55) })))
    .returning();
  const branchAttendance: (typeof s.studentAttendance.$inferInsert)[] = [];
  for (let ago = 1; ago <= 21; ago++) {
    const day = daysAgo(ago);
    for (const k of branchClasses.filter((x) => x.weekday === ((day.getDay() + 6) % 7) + 1)) {
      branchStudents.forEach((st, i) => {
        if (rand() < BRANCH_STUDENTS[i].perWeek / 4) branchAttendance.push({ classId: k.id, date: ymd(day), studentId: st.id, createdAt: day });
      });
    }
  }
  await db.insert(s.studentAttendance).values(branchAttendance);

  console.info(
    [
      `Demo pronta: academia "${academy.name}" com ${students.length} alunos, ${classes.length} aulas na semana, ${attendance.length} presenças em chamadas,`,
      `4 eventos, 4 planos, ${payments.length} pagamentos e 8 gastos (três fixos por mês).`,
      `Segunda academia do mesmo dono: "${branch.name}" com ${branchStudents.length} alunos e ${branchClasses.length} aulas na semana.`,
      `Professor (dono):   ${email(PROFESSOR.handle)}`,
      `Professora (coach): ${email(COACH.handle)}`,
      `Pediu para entrar na equipe: ${email(APPLICANT.handle)}`,
      `Aluno (vê a própria ficha): ${email(STUDENT.handle)}`,
      "Entre com qualquer um destes e-mails; o código aparece no log da API.",
    ].join("\n"),
  );
  await handle.close();
}

void main();
