// Domain vocabulary and validation shared by the app and the API.
import { z } from "zod";

import type { Messages } from "./i18n/pt";

/** Schemas carry `validation` keys as messages; the app and the API translate them (validationMessage). */
const v = (key: keyof Messages["validation"]) => key;

/** IBJJF kids belts (4–15 anos), lowest first; each colour comes with a white- and a black-centred variant. */
export const KIDS_BELTS = [
  "grey_white", "grey", "grey_black",
  "yellow_white", "yellow", "yellow_black",
  "orange_white", "orange", "orange_black",
  "green_white", "green", "green_black",
] as const;
export const ADULT_BELTS = ["white", "blue", "purple", "brown", "black"] as const;
/** Every belt, lowest rank first; academy rosters sort by this order. */
export const BELTS = [...KIDS_BELTS, ...ADULT_BELTS] as const;
export type Belt = (typeof BELTS)[number];

export const SESSION_KINDS = ["gi", "nogi", "open_mat", "drill", "private", "competition", "teaching"] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

/** Stored on every session (database enum); the diary is private for now, so nothing reads it. */
export const VISIBILITIES = ["public", "followers", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const ACADEMY_ROLES = ["owner", "coach", "student"] as const;
export type AcademyRole = (typeof ACADEMY_ROLES)[number];

export const MIN_AGE = 13;
export const ADULT_AGE = 18;

/** Age reached during `year`; birth year is all we store, so this is the conservative bound. */
export function ageInYear(birthYear: number, year = new Date().getFullYear()) {
  return year - birthYear;
}
export function isMinor(birthYear: number, year?: number) {
  return ageInYear(birthYear, year) < ADULT_AGE;
}

/** Belts a picker offers: kids belts only to minors, but never hide the belt already held. */
export function beltOptions(birthYear: number | null | undefined, current?: Belt): readonly Belt[] {
  if (birthYear && isMinor(birthYear)) return BELTS;
  return current && KIDS_BELTS.some((b) => b === current) ? [current, ...ADULT_BELTS] : ADULT_BELTS;
}

const currentYear = () => new Date().getFullYear();

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,30}$/, v("username"));

export const profileInput = z.object({
  username: usernameSchema,
  name: z.string().trim().min(1).max(80),
  birthYear: z
    .number()
    .int()
    .refine((y) => y >= 1900 && ageInYear(y, currentYear()) >= MIN_AGE, v("minAge")),
  belt: z.enum(BELTS),
  stripes: z.number().int().min(0).max(6),
});
export type ProfileInput = z.infer<typeof profileInput>;

/** Profile photo as a data URL; the app sends a 256×256 JPEG, the API accepts up to ~150 KB. */
export const AVATAR_MAX_BYTES = 150_000;
export const avatarInput = z.object({
  image: z
    .string()
    .max(Math.ceil((AVATAR_MAX_BYTES * 4) / 3) + 64, v("imageTooLarge"))
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/, v("imageType")),
});

export const profilePatch = profileInput.omit({ birthYear: true }).partial();

/** A finish in an old session log (the diary's table stays in the database). */
export type FinishCount = { name: string; count: number };

export const ACADEMY_STATUSES = ["pending", "approved", "rejected"] as const;
export type AcademyStatus = (typeof ACADEMY_STATUSES)[number];

/** How the person registering relates to the academy. */
export const REQUESTER_ROLES = ["owner", "head_coach", "manager"] as const;
export type RequesterRole = (typeof REQUESTER_ROLES)[number];

/** Links people tap: web pages only, so a stored link can never open the dialler or another app. */
const webUrl = (key: keyof Messages["validation"]) => z.url({ protocol: /^https?$/, error: v(key) });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined);

/**
 * Registration of an academy. Everything an admin needs to confirm that the academy exists and that
 * the requester runs it: public contact channels to check against, and how to verify the requester.
 */
const academyFields = z.object({
  name: z.string().trim().min(2, v("academyName")).max(80),
  affiliation: optionalText(80),
  address: z.string().trim().min(5, v("address")).max(200),
  postalCode: optionalText(20),
  city: z.string().trim().min(2, v("city")).max(80),
  country: z.string().trim().length(2, v("country")).toUpperCase(),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{6,30}$/, v("phone")),
  email: z.email(v("email")).optional().or(z.literal("").transform(() => undefined)),
  website: webUrl("website").optional().or(z.literal("").transform(() => undefined)),
  instagram: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, ""))
    .pipe(z.string().regex(/^[A-Za-z0-9._]{0,30}$/, v("instagram")))
    .optional()
    .transform((v) => v || undefined),
});
const hasWebOrInstagram = (a: { website?: string; instagram?: string }) => !!(a.website || a.instagram);
const webOrInstagramIssue = { message: v("webOrInstagram"), path: ["website"] };

export const academyInput = academyFields
  .extend({
    requesterRole: z.enum(REQUESTER_ROLES),
    proof: z.string().trim().min(20, v("proof")).max(2000),
  })
  .refine(hasWebOrInstagram, webOrInstagramIssue);
/** Admin correction of an academy's details (any status); its address (slug) never changes. */
export const academyEdit = academyFields.refine(hasWebOrInstagram, webOrInstagramIssue);
export type AcademyInput = z.infer<typeof academyInput>;

export const academyReview = z
  .object({ decision: z.enum(["approve", "reject"]), note: z.string().trim().max(1000).optional() })
  .refine((r) => r.decision === "approve" || (r.note?.length ?? 0) >= 5, { message: v("rejectReason"), path: ["note"] });

/** A weekly class on the academy timetable (times are the academy's local time). */
export const classInput = z.object({
  weekday: z.number().int().min(1).max(7),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, v("time")),
  durationMin: z.number().int().min(15).max(300),
  title: z.string().trim().min(2, v("classTitle")).max(60),
  kind: z.enum(SESSION_KINDS),
  /** Visitors may ask for a trial class in it, while the academy's public page is open. */
  trial: z.boolean().default(true),
});
export type ClassInput = z.infer<typeof classInput>;

/** Roll call: one person's sheet for one class on one date, as it stands when they save it. */
export const attendanceInput = z.object({
  date: z.iso.date(),
  /** Who is ticked on the sheet. */
  studentIds: z.array(z.string().min(1)).max(500),
  /** Who was ticked when the sheet was read and is not any more. Only these come off: a name that someone else added since (a student at the tablet, another coach) is on neither list, and stays. */
  untickedIds: z.array(z.string().min(1)).max(500).default([]),
  /** What was taught; shown in the calendar. */
  topic: z.string().trim().max(200).optional().transform((v) => v || undefined),
});

// ---------- Roll call taken by the students, on a device staff hand over (the kiosk) ----------

/** The PIN staff choose at the hand-over and give to take the device back. */
const kioskPin = z.string().regex(/^\d{4}$/, v("pin"));
export const kioskInput = z.object({ date: z.iso.date(), pin: kioskPin });
export const kioskUnlockInput = z.object({ pin: kioskPin });
export const kioskCheckInInput = z.object({ studentId: z.string().min(1) });
/** A student's own check-in code: four digits the staff give them, typed at the tablet instead of the name. */
export const kioskCodeInput = z.object({ code: z.string().regex(/^\d{4}$/, v("checkInCode")) });

// ---------- Students (records kept by the academy's staff; a student has no account) ----------

/** A form sends an empty field as "": nothing is kept for it. */
const blank = z.literal("").transform(() => undefined);
const phoneNumber = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{6,30}$/, v("phone"))
  .optional()
  .or(blank);

export const studentInput = z.object({
  name: z.string().trim().min(2, v("studentName")).max(80),
  belt: z.enum(BELTS),
  stripes: z.number().int().min(0).max(6),
  birthDate: z.iso.date().optional().or(blank),
  phone: phoneNumber,
  email: z.email(v("email")).max(120).optional().or(blank),
  /** Who to call if something happens in class; for a minor, the guardian. */
  emergencyName: optionalText(80),
  emergencyPhone: phoneNumber,
  /** The day they started training here, when that is not the day the record is made. */
  joinedOn: z.iso.date().optional().or(blank),
  notes: optionalText(500),
  /** The student (or the guardian) agreed to the academy keeping health data and body measurements. */
  healthConsent: z.boolean().default(false),
  /** Injuries, allergies, medication. Kept only with the consent. */
  healthNotes: optionalText(1000),
  /** False once the student has left the academy. */
  active: z.boolean().default(true),
});
export type StudentInput = z.infer<typeof studentInput>;

// ---------- Trial classes (asked for by visitors, on the academy's public page) ----------

/** A request waits (pending), is confirmed by the staff, and after the class the visitor came, missed it or joined as a student. */
export const TRIAL_STATUSES = ["pending", "confirmed", "came", "missed", "joined"] as const;
export type TrialStatus = (typeof TRIAL_STATUSES)[number];
/** How many days ahead a visitor can pick a class. */
export const TRIAL_DAYS_AHEAD = 14;
/** A request that did not become a student is erased this many days after its class. */
export const TRIAL_KEPT_DAYS = 90;

/** What a visitor sends. `website` is a trap: people never see the field, robots fill it in. */
export const trialInput = z.object({
  classId: z.string().min(1).max(64),
  date: z.iso.date(),
  name: z.string().trim().min(2, v("studentName")).max(80),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{6,30}$/, v("phone")),
  note: optionalText(300),
  website: z.string().max(200).optional(),
});
/** What the staff set by hand; "joined" comes only from making the student's record. */
export const trialStatusInput = z.object({ status: z.enum(["pending", "confirmed", "came", "missed"]) });

/** A body measure with one decimal, within what a person can measure; empty when it was not taken. */
const measure = (min: number, max: number) =>
  z
    .number(v("measure"))
    .min(min, v("measure"))
    .max(max, v("measure"))
    .transform((n) => Math.round(n * 10) / 10)
    .nullish();
/** What was measured on a day: at least one of weight (kg), height (cm), muscle mass (kg) and body fat (%). */
export const measurementInput = z
  .object({ measuredOn: z.iso.date(), weightKg: measure(10, 300), heightCm: measure(50, 250), muscleKg: measure(5, 150), fatPct: measure(2, 70) })
  .refine((m) => [m.weightKg, m.heightCm, m.muscleKg, m.fatPct].some((x) => x != null), { message: v("measurementEmpty"), path: ["weightKg"] });
/** Body mass index, from a weight in kg and a height in cm. */
export const bmi = (weightKg: number, heightCm: number) => Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;

/** A graduation: the belt (or stripe) the student received and when. */
export const graduationInput = z.object({
  belt: z.enum(BELTS),
  stripes: z.number().int().min(0).max(6),
  promotedOn: z.iso.date(),
});

// ---------- Graduation rules (how many classes the next stripe or belt takes) ----------

/** Stripes a coloured belt takes before the next belt. */
export const BELT_STRIPES = 4;
/** Where the academy set none. Kids move faster; the black belt's degrees go by years, so it has no rule (0). */
const STEP_CLASSES: Partial<Record<Belt, number>> = { white: 40, blue: 60, purple: 70, brown: 80, black: 0 };
const KIDS_STEP_CLASSES = 20;
export type GraduationRules = Record<Belt, number>;
/** Classes in the rank before the next step, belt by belt: what the academy set, the defaults elsewhere. 0 = no rule for that belt. */
export function graduationRules(set: Partial<Record<Belt, number>> | null | undefined): GraduationRules {
  return Object.fromEntries(BELTS.map((b) => [b, set?.[b] ?? STEP_CLASSES[b] ?? KIDS_STEP_CLASSES])) as GraduationRules;
}
export const graduationRulesInput = z.object({ rules: z.record(z.enum(BELTS), z.number().int().min(0).max(999)) });
/** Classes since the last graduation against what the rank asks for. */
export type RankProgress = { classes: number; needed: number };
export const readyToGraduate = (p: RankProgress) => p.needed > 0 && p.classes >= p.needed;
/**
 * The rank after this one: a stripe more, then the next belt of the same ladder (a child on white goes to
 * the kids' belts). Null where the ladder ends: the coach picks.
 */
export function nextRank(belt: Belt, stripes: number, minor = false): { belt: Belt; stripes: number } | null {
  if (belt === "black") return stripes < 6 ? { belt, stripes: stripes + 1 } : null;
  if (stripes < BELT_STRIPES) return { belt, stripes: stripes + 1 };
  if (belt === "white" && minor) return { belt: KIDS_BELTS[0], stripes: 0 };
  const ladder: readonly Belt[] = KIDS_BELTS.some((b) => b === belt) ? KIDS_BELTS : ADULT_BELTS;
  const next = ladder[ladder.indexOf(belt) + 1];
  return next ? { belt: next, stripes: 0 } : null;
}

// ---------- Calendar ----------

export const EVENT_KINDS = ["competition", "seminar", "graduation", "open_mat", "social", "other"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

const optionalUrl = webUrl("link").optional().or(z.literal("").transform(() => undefined));

/** Something on the academy calendar besides the weekly classes. Competitions take sign-ups and results. */
export const eventInput = z
  .object({
    kind: z.enum(EVENT_KINDS),
    title: z.string().trim().min(2, v("eventTitle")).max(100),
    description: z.string().trim().max(3000).optional().transform((v) => v || undefined),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }).optional(),
    location: z.string().trim().max(200).optional().transform((v) => v || undefined),
    url: optionalUrl,
    /** Competitions: the organizer's sign-up deadline, as a reminder. */
    signupUntil: z.iso.date().optional().or(z.literal("").transform(() => undefined)),
  })
  .refine((e) => !e.endsAt || e.endsAt >= e.startsAt, { message: v("endBeforeStart"), path: ["endsAt"] });
export type EventInput = z.infer<typeof eventInput>;

export const RESULTS = ["gold", "silver", "bronze", "participated"] as const;
export type Result = (typeof RESULTS)[number];

/** A student going to an event. */
export const attendeeInput = z.object({
  /** Competitions: division as the athlete registered (e.g. "Adulto · Azul · -76 kg"). */
  category: z.string().trim().max(100).optional().transform((v) => v || undefined),
});

/** One date of a weekly class: cancelled (holiday) and/or a note; the topic is set with the roll call. */
export const occurrenceInput = z.object({
  cancelled: z.boolean(),
  note: z.string().trim().max(300).optional().transform((v) => v || undefined),
});

// ---------- Techniques (not in the app any more; the database keeps the tables and these enums) ----------

export const TECHNIQUE_CATEGORIES = ["takedown", "guard", "pass", "sweep", "control", "submission", "escape"] as const;
export type TechniqueCategory = (typeof TECHNIQUE_CATEGORIES)[number];

export const TECHNIQUE_POSITIONS = [
  "standing", "closed_guard", "open_guard", "half_guard", "side_control", "mount", "knee_on_belly", "back", "turtle", "leg_entanglement",
] as const;
export type TechniquePosition = (typeof TECHNIQUE_POSITIONS)[number];

// ---------- Billing (record keeping only: the app never moves money) ----------

export const PAYMENT_METHODS = ["cash", "mbway", "transfer", "card", "other"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, v("month"));

export const planInput = z.object({
  name: z.string().trim().min(2, v("planName")).max(60),
  /** Cents; 0 = exempt (scholarship, staff). */
  priceCents: z.number().int().min(0).max(1_000_000),
  periodMonths: z.number().int().min(1).max(12),
});

export const paymentInput = z.object({
  studentId: z.string().min(1),
  amountCents: z.number().int().min(0).max(10_000_000),
  method: z.enum(PAYMENT_METHODS),
  paidOn: z.iso.date(),
  /** First month covered, YYYY-MM. */
  coversFrom: month,
  months: z.number().int().min(1).max(12),
  note: z.string().trim().max(300).optional().transform((v) => v || undefined),
});

export const EXPENSE_CATEGORIES = ["rent", "payroll", "utilities", "equipment", "marketing", "taxes", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

/** Money the academy spent, recorded by its owner. A fixed cost (`monthly`: rent, wages) counts every month, see expenseCountsIn. */
export const expenseInput = z
  .object({
    description: z.string().trim().min(2, v("expenseDescription")).max(80),
    category: z.enum(EXPENSE_CATEGORIES),
    amountCents: z.number().int().min(1, v("amount")).max(100_000_000),
    /** The day it was paid; for a fixed cost, any day of the first month it counts. */
    spentOn: z.iso.date(),
    monthly: z.boolean().default(false),
    /** The last month a fixed cost counts, YYYY-MM; empty while it goes on. */
    endsOn: month.nullish().or(z.literal("").transform(() => null)),
  })
  .refine((e) => !e.monthly || !e.endsOn || e.endsOn >= e.spentOn.slice(0, 7), { message: v("endBeforeStart"), path: ["endsOn"] })
  .transform((e) => ({ ...e, endsOn: (e.monthly && e.endsOn) || null }));
export type ExpenseInput = z.infer<typeof expenseInput>;

/** Whether an expense counts in a month (YYYY-MM): a fixed cost from its first month to its last, anything else in the month it was paid. */
export function expenseCountsIn(e: { spentOn: string; monthly: boolean; endsOn: string | null }, month: string) {
  const first = e.spentOn.slice(0, 7);
  return e.monthly ? first <= month && (!e.endsOn || month <= e.endsOn) : first === month;
}

/** "frozen": the membership is on hold this month and nothing from before is in open. */
export const BILLING_STATUSES = ["paid", "due", "late", "exempt", "no_plan", "frozen"] as const;
export type BillingStatus = (typeof BILLING_STATUSES)[number];
/** What a plan comes to in a month: a quarterly plan, a third of its price. */
export const monthlyCents = (plan: { priceCents: number; periodMonths: number } | null) => (plan ? Math.round(plan.priceCents / plan.periodMonths) : 0);
/** What settles the months in open: whole periods of the plan (a quarterly plan is paid a quarter at a time). */
export const owedCents = (plan: { priceCents: number; periodMonths: number }, months: number) => Math.ceil(months / plan.periodMonths) * plan.priceCents;
/**
 * A link that opens WhatsApp with a message written, for the person to read and send themselves. The chat
 * opens on the number only when it carries its country code ("+351 912…"); otherwise WhatsApp asks whom
 * to send it to.
 */
export const whatsappLink = (phone: string | null, text: string) => `https://wa.me/${phone?.trim().startsWith("+") ? phone.replace(/\D/g, "") : ""}?text=${encodeURIComponent(text)}`;

/** A membership on hold, from a month to another (both included): those months are not charged. No end while nobody knows when the student is back. */
export const freezeInput = z
  .object({ from: month, until: month.nullable() })
  .refine((f) => !f.until || f.until >= f.from, { message: v("dateRange"), path: ["until"] });
export type Freeze = { frozenFrom: string | null; frozenUntil: string | null };
/** Whether the membership is on hold in a month ("YYYY-MM"). */
export const frozenIn = (f: Freeze, month: string) => !!f.frozenFrom && f.frozenFrom <= month && (!f.frozenUntil || month <= f.frozenUntil);

/** "YYYY-MM" plus n months. */
export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export const REPORT_TARGETS = ["user", "session", "comment", "academy"] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const reportInput = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.string().min(1),
  reason: z.string().trim().min(3).max(1000),
});

/**
 * What an admin does with the reports on one target. "remove" deletes a session or comment and
 * rejects an academy (hiding it); the profile itself is never deleted, only suspended. Suspending and
 * rejecting tell the person why, so they need a note.
 */
export const REPORT_ACTIONS = ["dismiss", "remove", "remove_avatar", "suspend"] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];
export const reportResolution = z
  .object({
    targetType: z.enum(REPORT_TARGETS),
    targetId: z.string().min(1),
    action: z.enum(REPORT_ACTIONS),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((r) => r.action !== "remove" || r.targetType !== "user", { message: v("profilesNotRemoved"), path: ["action"] })
  .refine((r) => !(r.action === "suspend" || (r.action === "remove" && r.targetType === "academy")) || (r.note?.length ?? 0) >= 5, {
    message: v("reasonForPerson"),
    path: ["note"],
  });

export const suspensionInput = z.object({ reason: z.string().trim().min(5, v("reasonForPerson")).max(1000) });

/** Feature flag: on for everyone, or only for the listed usernames (beta testers). */
export const featureFlagInput = z.object({
  enabledForAll: z.boolean(),
  usernames: z.array(usernameSchema).max(500).default([]),
});
export const FLAG_KEY = /^[a-z0-9][a-z0-9_-]{1,39}$/;

