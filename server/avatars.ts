// Profile photo bytes, in the `avatars` table: only accounts (owners and coaches) have a photo, and the
// app shrinks each to a few KB before sending it, so they need no file storage of their own.
import { eq } from "drizzle-orm";

import type { Db } from "./db/client";
import * as s from "./db/schema";

export async function saveAvatar(db: Db, userId: string, mime: string, bytes: Buffer) {
  const data = bytes.toString("base64");
  await db
    .insert(s.avatars)
    .values({ userId, mime, data })
    .onConflictDoUpdate({ target: s.avatars.userId, set: { mime, data, updatedAt: new Date() } });
  // A new URL on every change, so the photo can be cached forever.
  const avatarUrl = `/api/avatars/${userId}?v=${Date.now().toString(36)}`;
  await db.update(s.profiles).set({ avatarUrl }).where(eq(s.profiles.userId, userId));
  return avatarUrl;
}

export async function readAvatar(db: Db, userId: string): Promise<{ mime: string; bytes: Uint8Array<ArrayBuffer> } | null> {
  const [a] = await db.select({ mime: s.avatars.mime, data: s.avatars.data }).from(s.avatars).where(eq(s.avatars.userId, userId));
  return a ? { mime: a.mime, bytes: new Uint8Array(Buffer.from(a.data, "base64")) } : null;
}

/** Erasing the account needs no call here: the row goes with the user. */
export async function removeAvatar(db: Db, userId: string) {
  await db.delete(s.avatars).where(eq(s.avatars.userId, userId));
  await db.update(s.profiles).set({ avatarUrl: null }).where(eq(s.profiles.userId, userId));
}
