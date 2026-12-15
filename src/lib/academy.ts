// What the academy screens read from the API, in the shapes it answers with. Changes go through
// useSave (queries.ts), which reads everything on screen again.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useParams } from "react-router";

import type { NotificationType } from "../../server/notify";
import type { AcademyRole, AcademyStatus, Belt, BillingStatus, EventKind, ExpenseCategory, PaymentMethod, RequesterRole, Result, SessionKind } from "@/shared/domain";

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

/** A student is a record the staff keep, not an account. */
export type Student = Graded & { birthDate: string | null; phone: string | null; active: boolean; attendance30d: number };
export type Graduation = { id: string; belt: Belt; stripes: number; promotedOn: string };
export type StudentDetail = Omit<Student, "attendance30d"> & { promotions: Graduation[] };
export type RankingRow = Graded & { classes: number };
export type Inactive = { days: number; students: (Graded & { phone: string | null; lastSeen: string | null })[] };

/** A weekly class: weekday 1 (Monday) to 7 (Sunday), start in the academy's local time. */
export type AcademyClass = { id: string; academyId: string; weekday: number; startTime: string; durationMin: number; title: string; kind: SessionKind };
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
export type BillingStudent = Graded & { phone: string | null; planId: string | null; plan: Plan | null; lastPayment: Payment | null; status: BillingStatus; paidThrough: string | null; lateMonths: number };
export type Billing = { billingDueDay: number; plans: Plan[]; students: BillingStudent[] };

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
  expected: { monthlyCents: number; paying: number };
  late: { cents: number; students: { id: string; name: string; lateMonths: number; cents: number }[] };
  expenses: Expense[];
};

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
export type AdminAcademy = Omit<Academy, "studentCount" | "membership" | "registration"> & {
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
export const useBilling = (id: string) => useGet<Billing>(`/academies/${id}/billing`);
export const useFinance = (id: string) => useGet<Finance>(`/academies/${id}/finance`);
export const usePayments = (id: string, studentId: string) => useGet<Payment[]>(`/academies/${id}/students/${studentId}/payments`);
export const useNotifications = () => useGet<Notification[]>("/me/notifications");
export const useAdminAcademies = (status: AcademyStatus) => useGet<AdminAcademyRow[]>(`/admin/academies?status=${status}`);
export const useAdminAcademy = (id: string) => useGet<AdminAcademy>(`/admin/academies/${id}`);
