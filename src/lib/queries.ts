// What the app reads from and writes to the API about the signed-in person. One rule keeps it simple:
// after any change, everything on screen is read again.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { AcademyRole, AcademyStatus, Belt } from "@/shared/domain";

import { api } from "./api";

export type Profile = { userId: string; username: string; name: string; birthYear: number; belt: Belt; stripes: number; avatarUrl: string | null };

export type Me = {
  user: { id: string; email: string; name: string };
  profile: Profile | null;
  /** The academies the person runs or asked to help run, oldest first. */
  memberships: { academy: { id: string; name: string; slug: string; status: AcademyStatus }; role: AcademyRole; status: "pending" | "active" }[];
  /** The records academies keep under the e-mail of this login: what the person reads as a student (or as a student's parent). */
  students: { id: string; name: string; belt: Belt; stripes: number; academy: { id: string; name: string; slug: string } }[];
  unreadNotifications: number;
  /** What waits for a decision, for the people who review academies; null for everyone else. */
  admin: { pendingAcademies: number; openReports: number } | null;
};

/** "Has this class started?" is answered in the time zone of the device, where the academy is. */
export const tz = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);

export const useMe = () => useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/me") });

/** The signed-in person's profile, on screens behind the gate (which only opens once there is one). */
export function useProfile(): Profile {
  const profile = useMe().data?.profile;
  if (!profile) throw new Error("useProfile on a screen outside the gate");
  return profile;
}

/** Leaving (sign-out, account deleted): forgets everything read so far, which sends the app back to the login. */
export function useLeave(send: () => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: send, onSuccess: () => client.resetQueries() });
}

/** A change sent to the API; when it succeeds, every query on screen is read again. */
export function useSave<TInput = void, TOutput = unknown>(send: (input: TInput) => Promise<TOutput>) {
  const client = useQueryClient();
  // Not awaited: the caller moves on (to the saved record, say) while the screens behind refresh.
  return useMutation({ mutationFn: send, onSuccess: () => void client.invalidateQueries() });
}
