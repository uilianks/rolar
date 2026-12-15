// Routes that belong to no single area: profile photos and the report form.
import { Hono } from "hono";

import { reportInput } from "../../src/shared/domain";
import { readAvatar } from "../avatars";
import * as s from "../db/schema";
import { type AppEnv, body, fail, viewer } from "../http";

export const publicRoutes = new Hono<AppEnv>();

/**
 * Profile photos are public like the name, so <img> tags and caches need no cookies. Minors never
 * have one (canHaveAvatar), and the URL is versioned, so it is cached forever.
 */
publicRoutes.get("/avatars/:userId", async (c) => {
  const a = await readAvatar(c.get("db"), c.req.param("userId"));
  if (!a) fail(404, "noPhoto");
  return c.body(a.bytes, 200, {
    "Content-Type": a.mime,
    "Cache-Control": "public, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
});

/** Notice-and-action entry point (DSA art. 16); reviewed by the maintainers. */
publicRoutes.post("/reports", async (c) => {
  const userId = viewer(c);
  const input = await body(c, reportInput);
  const [row] = await c.get("db").insert(s.reports).values({ ...input, reporterId: userId }).returning({ id: s.reports.id });
  return c.json(row, 201);
});
