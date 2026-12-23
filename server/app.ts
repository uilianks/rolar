import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { ZodError } from "zod";

import { messages, requestLocale } from "../src/shared/i18n";
import type { Auth } from "./auth";
import type { Db } from "./db/client";
import { fail, Failure, type AppEnv } from "./http";
import type { Mailer } from "./mail";
import { kioskAllows } from "./policies";
import { academiesRoutes } from "./routes/academies";
import { adminRoutes } from "./routes/admin";
import { billingRoutes } from "./routes/billing";
import { financeRoutes } from "./routes/finance";
import { calendarRoutes } from "./routes/calendar";
import { classesRoutes } from "./routes/classes";
import { kioskRoutes } from "./routes/kiosk";
import { me } from "./routes/me";
import { publicRoutes } from "./routes/public";
import { studentsRoutes } from "./routes/students";
import { trialsRoutes } from "./routes/trials";

/**
 * Where a request really goes. A link-preview robot (WhatsApp, Instagram) asking for an academy's public
 * page, /a/slug, is sent to this server instead of the web app (scripts/vercel-output.mjs picks them by
 * user agent): it gets the API's preview of that page, which is all a robot reads.
 */
export function routed(request: Request) {
  const url = new URL(request.url);
  const page = url.pathname.match(/^\/a\/([^/]+)\/?$/);
  return page ? new Request(new URL(`/api/public/academies/${page[1]}/preview`, url), request) : request;
}

export function createApp({
  db,
  auth,
  trustedOrigins,
  adminEmails,
  mail,
  baseUrl,
}: {
  db: Db;
  auth: Auth;
  trustedOrigins: string[];
  adminEmails: string[];
  mail: Mailer;
  baseUrl: string;
}) {
  const app = new Hono<AppEnv>().basePath("/api");

  app.use("*", async (c, next) => {
    c.set("locale", requestLocale(c.req.header("accept-language")));
    await next();
  });

  // The web app is served from this same origin (through Vite's proxy in development), so there is no
  // CORS: browsers already refuse other sites reading our answers. Changes need one more check (CSRF),
  // behind the SameSite=Lax session cookie: browsers always say where a cross-site request comes from
  // (Origin, Sec-Fetch-Site), so a change sent from another site is refused.
  app.use("*", async (c, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
      const origin = c.req.header("origin");
      const crossSite = c.req.header("sec-fetch-site") === "cross-site";
      if ((origin && !trustedOrigins.includes(origin)) || (crossSite && !origin)) {
        return c.json({ error: messages(c.get("locale")).errors.originNotAllowed }, 403);
      }
    }
    await next();
  });

  app.use("*", async (c, next) => {
    c.set("db", db);
    c.set("auth", auth);
    c.set("mail", mail);
    c.set("baseUrl", baseUrl);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    // Before the login routes too: a device handed to the students gets nothing from them either.
    if (session?.session.kioskClassId && !kioskAllows(c.req.path.slice("/api".length))) fail(423, "kioskOnly");
    c.set("userId", session?.user.id ?? null);
    c.set("sessionId", session?.session.id ?? null);
    // Login proves the e-mail (code or Google), so the admin list is a list of e-mails, and a student's
    // record is theirs to read by the e-mail on it (policies.ownRecords).
    const email = session?.user.emailVerified ? session.user.email.toLowerCase() : null;
    c.set("email", email);
    c.set("isAdmin", !!email && adminEmails.includes(email));
    c.set("adminEmails", adminEmails);
    await next();
  });

  app.on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw));

  app.get("/health", (c) => c.json({ ok: true }));
  /** What the login screen needs before anyone is signed in: which ways of signing in this server offers. */
  app.get("/config", (c) => c.json({ googleLogin: "google" in auth.options.socialProviders }));
  app.route("/me", me);
  app.route("/", publicRoutes);
  app.route("/", academiesRoutes);
  app.route("/", studentsRoutes);
  app.route("/", classesRoutes);
  app.route("/", kioskRoutes);
  app.route("/", calendarRoutes);
  app.route("/", billingRoutes);
  app.route("/", financeRoutes);
  app.route("/", trialsRoutes);
  app.route("/admin", adminRoutes);

  app.onError((err, c) => {
    const m = messages(c.get("locale") ?? "en");
    if (err instanceof Failure) return c.json({ error: err.text(m) }, err.status);
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    // A query or path parameter that failed its schema: the caller's mistake, not ours.
    if (err instanceof ZodError) return c.json({ error: m.errors.invalidRequest }, 400);
    console.error(err);
    return c.json({ error: m.errors.internal }, 500);
  });
  app.notFound((c) => c.json({ error: messages(c.get("locale") ?? "en").errors.routeNotFound }, 404));

  return app;
}
