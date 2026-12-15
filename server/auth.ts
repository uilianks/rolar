import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { eq } from "drizzle-orm";
import { emailOTP } from "better-auth/plugins";

import { messages, requestLocale, type Locale } from "../src/shared/i18n";
import type { Db } from "./db/client";
import * as schema from "./db/schema";
import type { Env } from "./env";

/**
 * Login is a 6-digit code sent by e-mail: it works the same in the browser and in the installed app
 * (a magic link would open the browser, not the installed app).
 */
export type LoginCodeSender = (email: string, code: string, locale: Locale) => Promise<void>;

/** Resend in production; in development the code is printed so login works without an e-mail domain. */
export function defaultLoginCodeSender(env: Env): LoginCodeSender {
  if (!env.RESEND_API_KEY) {
    return async (email, code) => console.info(`[login-code] ${email}: ${code}`);
  }
  return async (email, code, locale) => {
    const m = messages(locale).loginEmail;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: email,
        subject: m.subject(code),
        text: m.text(code),
      }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  };
}

export function createAuth(db: Db, env: Env, sendLoginCode: LoginCodeSender = defaultLoginCodeSender(env)) {
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    basePath: "/api/auth",
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
        rateLimit: schema.rateLimit,
      },
    }),
    // Kept in the database: in-memory counters would be per serverless instance. Login codes are
    // the expensive path (each one is an e-mail), so they get a tighter budget, counted per IP. A whole
    // class on the gym's Wi-Fi shares one IP, so the budget fits a full class signing in at once.
    rateLimit: {
      enabled: env.NODE_ENV === "production",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/email-otp/send-verification-otp": { window: 600, max: 30 },
        "/sign-in/email-otp": { window: 600, max: 60 },
      },
    },
    trustedOrigins: env.TRUSTED_ORIGINS,
    // Read with every session, so the API knows without another query that a device is with the students (routes/kiosk.ts).
    session: { additionalFields: { kioskClassId: { type: "string", required: false, input: false } } },
    // Suspended accounts (moderation) get no new session, whatever the login method.
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [u] = await db
              .select({ suspendedAt: schema.user.suspendedAt, reason: schema.user.suspensionReason })
              .from(schema.user)
              .where(eq(schema.user.id, session.userId));
            if (u?.suspendedAt) throw new APIError("FORBIDDEN", { code: "ACCOUNT_SUSPENDED", message: u.reason ?? "" });
          },
        },
      },
    },
    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
        : {},
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 5,
        sendVerificationOTP: ({ email, otp }, ctx) => sendLoginCode(email, otp, requestLocale(ctx?.request?.headers.get("accept-language"))),
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
