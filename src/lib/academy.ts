// What the academy screens read from the API, in the shapes it answers with. Changes go through
// useSave (queries.ts), which reads everything on screen again.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useParams } from "react-router";

import type { NotificationType } from "../../server/notify";
import type { AcademyRole, AcademyStatus, Belt, BillingStatus, EventKind, ExpenseCategory, Freeze, GraduationRules, PaymentMethod, RankProgress, RequesterRole, Result, SessionKind, TrialStatus } from "@/shared/domain";

import { api } from "./api";
import { tz, useMe } from "./queries";

/** Someone with a belt: a student on record or a person of the staff. */
export type Graded = { id: string; name: string; belt: Belt; stripes: number };

export type AcademyHit = { id: string; name: string; slug: string; city: string | null; country: string | null; studentCount: number };
export type Academy = {
  id: string;
  name: string;
  slug: string;
  affiliation: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  website: string | null;
  instagram: string | null;
  status: AcademyStatus;
  /** The owner opened the academy's public page (/a/slug), where visitors ask for a trial class. */
  trialsOpen: boolean;
  studentCount: number;
  /** The person's place on the staff, or their request to join it. */
  membership: { role: AcademyRole; status: "pending" | "active" } | null;
  /** Only for the person who registered it. */
  registration: {
    postalCode: string | null;
    phone: string | null;
    email: string | null;
    requesterRole: RequesterRole | null;
    proof: string | null;
    reviewNote: string | null;
  } | null;
};
/** The owner and the coaches (accounts). Requests to join come only to the owner. */
export type StaffMember = Graded & { avatarUrl: string | null; role: AcademyRole; status: "pending" | "active" };

/** A student is a record the staff keep, not an account. `frozenFrom`/`frozenUntil`: the membership on hold, month to month ("YYYY-MM"). */
export type Student = Graded &
  Freeze & {
  birthDate: string | null;
  phone: string | null;
  email: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  joinedOn: string | null;
  notes: string | null;
  active: boolean;
  /** Four digits the student types at the tablet instead of their name. */
  checkInCode: string | null;
  /** When the record was made (an instant): the day the student started, when the record names none. */
  createdAt: string;
  attendance30d: number;
  /** The last day they were marked present. */
  lastSeen: string | null;
  /** Classes since the last graduation, and what the belt asks for before the next stripe or belt (0: no rule). */
  rankClasses: number;
  rankNeeded: number;
};
export type Graduation = { id: string; belt: Belt; stripes: number; promotedOn: string };
/** What was measured on a day; a measure not taken is null. */
export type Measurement = { id: string; measuredOn: string; weightKg: number | null; heightCm: number | null; muscleKg: number | null; fatPct: number | null };
/** A class the student comes to, on a date its roll was called: there or missed. */
export type ClassDay = { classId: string; date: string; title: string; startTime: string; present: boolean };
/** Every presence counted, and the last `weeks` weeks class by class, latest first. */
export type StudentAttendance = { weeks: number; total: number; last: string | null; sessions: ClassDay[] };
/** An event the student was listed in, with the division and the result once it is recorded. */
export type StudentEvent = Pick<AcademyEvent, "id" | "title" | "kind" | "startsAt"> & { category: string | null; result: Result | null };
/** One record, opened: health data comes only here, and only while the student's consent is on the record. */
export type StudentDetail = Omit<Student, "attendance30d" | "lastSeen" | "rankClasses" | "rankNeeded"> & {
  /** `since`: the day of the graduation the classes are counted from; null when none was recorded here. */
  rank: RankProgress & { since: string | null };
  leftOn: string | null;
  healthConsentOn: string | null;
  healthNotes: string | null;
  promotions: Graduation[];
  measurements: Measurement[];
  attendance: StudentAttendance;
  events: StudentEvent[];
};
/** What only the staff read on a record: how to reach the student and what they noted about them. */
type StaffOnly = "birthDate" | "phone" | "email" | "emergencyName" | "emergencyPhone" | "notes" | "healthNotes";
/** A record as its page shows it: whole to the staff, without the staff's side to the student it is about. */
export type StudentRecord = Omit<StudentDetail, StaffOnly> & Partial<Pick<StudentDetail, StaffOnly>>;
/** Where a student stands with the fees, and each payment. `paidBy`: who pays for them, in a family. */
export type Fees = Pick<BillingStudent, "plan" | "status" | "paidThrough" | "lateMonths" | "owed"> & { paidBy: string | null; payments: OwnPayment[] };
/** The student's own record, as they read it once signed in: their fees come along. */
export type OwnRecord = Omit<StudentDetail, StaffOnly> & { fees: Fees };
export type RankingRow = Graded & { classes: number };
export type Inactive = { days: number; students: (Graded & { phone: string | null; lastSeen: string | null })[] };

/** A weekly class: weekday 1 (Monday) to 7 (Sunday), start in the academy's local time. */
export type AcademyClass = { id: string; academyId: string; weekday: number; startTime: string; durationMin: number; title: string; kind: SessionKind; trial: boolean };
export type RollCall = { class: AcademyClass; date: string; cancelled: boolean; note: string | null; topic: string | null; students: (Graded & { present: boolean })[] };
export type PendingRollCall = { class: AcademyClass; date: string };
/** What a device handed to the students shows: the roll call it is for, and name and belt of who is on the roll. */
export type Kiosk = Pick<RollCall, "class" | "date" | "students"> & { academy: { name: string; slug: string } };
export type Occurrence = { classId: string; date: string; cancelled: boolean; note: string | null; topic: string | null };

export type AcademyEvent = {
  id: string;
  academyId: string;
  kind: EventKind;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  url: string | null;
  signupUntil: string | null;
  going: number;
};
export type Attendee = Graded & { category: string | null; result: Result | null };
export type Medals = { year: number; total: Record<"gold" | "silver" | "bronze", number>; athletes: (Graded & Record<"gold" | "silver" | "bronze", number>)[] };

export type Plan = { id: string; name: string; priceCents: number; periodMonths: number };
export type Payment = { id: string; studentId: string; amountCents: number; method: PaymentMethod; paidOn: string; coversFrom: string; months: number; note: string | null };
/** A payment as the student who made it reads it: without the owner's note. */
export type OwnPayment = Omit<Payment, "studentId" | "note">;
/** `owed`: the months in open ("YYYY-MM", oldest first), this month included even before it is late. `payerId`: who pays for them, in a family. */
export type BillingStudent = Graded &
  Freeze & { phone: string | null; planId: string | null; payerId: string | null; plan: Plan | null; lastPayment: Payment | null; status: BillingStatus; paidThrough: string | null; lateMonths: number; owed: string[] };
/** `month`: what came in this month, what is still to come before the due day, and what is late. */
export type Billing = { billingDueDay: number; kioskFeeNotice: boolean; plans: Plan[]; students: BillingStudent[]; month: { receivedCents: number; dueCents: number; lateCents: number } };

export type Expense = { id: string; description: string; category: ExpenseCategory; amountCents: number; spentOn: string; monthly: boolean; endsOn: string | null };
/** An amount under a name: a plan, a payment method, a kind of expense. Largest first in every list. */
type Share<K> = { name: K; cents: number };
export type FinanceMonth = {
  month: string;
  revenueCents: number;
  expenseCents: number;
  /** Students who paid something in the month. */
  payers: number;
  /** On record at the end of the month. */
  students: number;
  joined: number;
  left: number;
  presences: number;
  /** Roll calls taken. */
  classes: number;
  byPlan: Share<string | null>[];
  byMethod: Share<PaymentMethod>[];
  byCategory: Share<ExpenseCategory>[];
};
/** The owner's overview: the last twelve months, oldest first, then how things stand today. */
export type Finance = {
  months: FinanceMonth[];
  /** Trial classes of the last `days` days: how many were asked for, came, and joined as students. */
  trials: { asked: number; came: number; joined: number; days: number };
  expected: { monthlyCents: number; paying: number };
  late: { cents: number; students: { id: string; name: string; lateMonths: number; cents: number }[] };
  expenses: Expense[];
};

/** A trial class asked for on the academy's public page, with the class it is for. */
export type Trial = { id: string; classId: string; date: string; name: string; phone: string; note: string | null; status: TrialStatus; studentId: string | null; createdAt: string; title: string; startTime: string };
/** What an academy shows on its public page, to someone without an account. */
export type PublicAcademy = Pick<Academy, "name" | "slug" | "affiliation" | "address" | "city" | "country" | "website" | "instagram"> & { postalCode: string | null; phone: string | null };
export type TrialSlot = { classId: string; date: string; title: string; startTime: string; durationMin: number; kind: SessionKind };
export type PublicPage = { academy: PublicAcademy; slots: TrialSlot[] };

export type Notification = {
  id: string;
  type: NotificationType;
  targetId: string | null;
  readAt: string | null;
  createdAt: string;
  actor: { id: string; name: string; avatarUrl: string | null } | null;
};

export type AdminAcademyRow = {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  status: AcademyStatus;
  submittedAt: string;
  reviewedAt: string | null;
  requester: { name: string | null; username: string | null } | null;
};
export type AdminAcademy = Omit<Academy, "studentCount" | "membership" | "registration" | "trialsOpen"> & {
  postalCode: string | null;
  phone: string | null;
  email: string | null;
  requesterRole: RequesterRole | null;
  proof: string | null;
  submittedAt: string;
  reviewNote: string | null;
  requester: { name: string; email: string; username: string | null; accountCreatedAt: string; academiesRegistered: number } | null;
  similar: { id: string; name: string; city: string | null; status: AcademyStatus }[];
};

/** Owner or accepted coach of an academy that passed review: only then does the API open anything. */
export const isStaff = (a: Academy) => a.status === "approved" && a.membership?.status === "active";
export const isOwner = (a: Academy) => isStaff(a) && a.membership?.role === "owner";

/** The academies the person runs: they are on the staff and the academy passed review. */
export function useMyAcademies() {
  return (useMe().data?.memberships ?? []).filter((m) => m.status === "active" && m.academy.status === "approved");
}

/**
 * The academy on screen: the one in the address when the person is on its staff. A screen with no
 * academy in its address (settings, "/") stays with the one opened last, which the device remembers.
 */
export function useMyAcademy() {
  const { id } = useParams();
  const running = useMyAcademies();
  const open = running.find((m) => m.academy.id === id || m.academy.slug === id);
  const openId = open?.academy.id;
  useEffect(() => {
    if (openId) localStorage.setItem("academy", openId);
  }, [openId]);
  return open ?? running.find((m) => m.academy.id === localStorage.getItem("academy")) ?? running[0] ?? null;
}

/** The person's own records as a student, in every academy that has the e-mail of their login on one. */
export const useOwnRecords = () => useMe().data?.students ?? [];

function useGet<T>(path: string, enabled = true) {
  return useQuery({ queryKey: [path], queryFn: () => api<T>(path), enabled });
}

export const useAcademies = (q: string) =>
  useQuery({ queryKey: ["academies", q], queryFn: () => api<AcademyHit[]>(`/academies?q=${encodeURIComponent(q)}`), placeholderData: keepPreviousData });
/** `id` may be the academy's id or its slug, here and in every hook below. */
export const useAcademy = (id: string) => useGet<Academy>(`/academies/${id}`);
export const useStaff = (id: string) => useGet<StaffMember[]>(`/academies/${id}/staff`);
export const useStudents = (id: string) => useGet<Student[]>(`/academies/${id}/students`);
export const useStudent = (id: string, studentId: string | undefined) => useGet<StudentDetail>(`/academies/${id}/students/${studentId}`, !!studentId);
export const useOwnRecord = (studentId: string | undefined) => useGet<OwnRecord>(`/me/students/${studentId}`, !!studentId);
export const useGraduation = (id: string) => useGet<{ rules: GraduationRules }>(`/academies/${id}/graduation`);
export const useRanking = (id: string) => useGet<RankingRow[]>(`/academies/${id}/ranking`);
export const useInactive = (id: string) => useGet<Inactive>(`/academies/${id}/inactive`);
export const useClasses = (id: string) => useGet<AcademyClass[]>(`/academies/${id}/classes`);
export const usePresentToday = (id: string) => useGet<Graded[]>(`/academies/${id}/attendance/today?tz=${tz}`);
export const usePendingRollCalls = (id: string) => useGet<PendingRollCall[]>(`/academies/${id}/attendance/pending?tz=${tz}`);
export const useRollCall = (id: string, classId: string, date: string) => useGet<RollCall>(`/academies/${id}/classes/${classId}/attendance?date=${date}&tz=${tz}`);
export const useCalendar = (id: string, from: string, to: string) =>
  useGet<{ classes: AcademyClass[]; occurrences: Occurrence[]; events: AcademyEvent[] }>(`/academies/${id}/calendar?from=${from}&to=${to}`);
export const useEvents = (id: string) => useGet<AcademyEvent[]>(`/academies/${id}/events`);
export const useEvent = (id: string, eventId: string | undefined) => useGet<AcademyEvent & { attendees: Attendee[] }>(`/academies/${id}/events/${eventId}`, !!eventId);
export const useMedals = (id: string) => useGet<Medals>(`/academies/${id}/medals`);
/** For the owner alone: anyone else passes `enabled` false. */
export const useBilling = (id: string, enabled = true) => useGet<Billing>(`/academies/${id}/billing`, enabled);
export const useFinance = (id: string) => useGet<Finance>(`/academies/${id}/finance`);
export const useTrials = (id: string, enabled = true) => useGet<Trial[]>(`/academies/${id}/trials`, enabled);
/** Without login: an academy's public page, and the academies that have one. */
export const usePublicPage = (slug: string) => useGet<PublicPage>(`/public/academies/${slug}?tz=${tz}`);
export const usePublicAcademies = (q: string) =>
  useQuery({ queryKey: ["public-academies", q], queryFn: () => api<Pick<PublicAcademy, "name" | "slug" | "city" | "country">[]>(`/public/academies?q=${encodeURIComponent(q)}`), placeholderData: keepPreviousData });
export const usePayments = (id: string, studentId: string) => useGet<Payment[]>(`/academies/${id}/students/${studentId}/payments`);
export const useNotifications = () => useGet<Notification[]>("/me/notifications");
export const useAdminAcademies = (status: AcademyStatus) => useGet<AdminAcademyRow[]>(`/admin/academies?status=${status}`);
export const useAdminAcademy = (id: string) => useGet<AdminAcademy>(`/admin/academies/${id}`);
