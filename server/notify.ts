import { and, eq, inArray, isNull } from "drizzle-orm";

import type { Db } from "./db/client";
import { notifications } from "./db/schema";

/** What the app tells an account about. The table also holds older kinds (social, student notices): those are no longer shown. */
export const NOTIFICATION_TYPES = [
  "membership_request",
  "membership_approved",
  "membership_rejected",
  "membership_removed",
  "ownership_received",
  "ownership_transferred",
  "academy_submitted",
  "academy_approved",
  "academy_rejected",
  "report_resolved",
  "content_removed",
  "trial_request",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/**
 * Records one notification per recipient, skipping the actor themself (null: a visitor without an account).
 * With `collapse`, recipients who still have an unread one of the same type and target are skipped, so a
 * burst (setting up a timetable, several trial requests) shows up once. Returns who was told.
 */
export async function notify(
  db: Db,
  type: NotificationType,
  actorId: string | null,
  recipients: string[],
  targetId: string | null = null,
  { collapse = false } = {},
) {
  let ids = [...new Set(recipients)].filter((r) => r !== actorId);
  if (collapse && ids.length && targetId) {
    const unread = await db
      .select({ userId: notifications.userId })
      .from(notifications)
      .where(and(inArray(notifications.userId, ids), eq(notifications.type, type), eq(notifications.targetId, targetId), isNull(notifications.readAt)));
    const skip = new Set(unread.map((r) => r.userId));
    ids = ids.filter((r) => !skip.has(r));
  }
  if (ids.length) await db.insert(notifications).values(ids.map((userId) => ({ userId, actorId, type, targetId })));
  return ids;
}
