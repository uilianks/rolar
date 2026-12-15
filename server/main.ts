import { createApp } from "./app";
import { createAuth, type LoginCodeSender } from "./auth";
import { createDb } from "./db/client";
import { type Env, loadEnv } from "./env";
import { defaultMailer, type Mailer } from "./mail";

/** Wires database, auth and routes from the environment; shared by the dev server, Vercel and tests. */
export async function buildApp(env: Env = loadEnv(), sendLoginCode?: LoginCodeSender, mail: Mailer = defaultMailer(env)) {
  const handle = await createDb(env.DATABASE_URL);
  const auth = createAuth(handle.db, env, sendLoginCode);
  // The web app is served from the API's own origin.
  const baseUrl = new URL(env.BETTER_AUTH_URL).origin;
  return { app: createApp({ db: handle.db, auth, trustedOrigins: env.TRUSTED_ORIGINS, adminEmails: env.ADMIN_EMAILS, mail, baseUrl }), handle, env };
}
