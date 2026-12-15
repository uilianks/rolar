import type { Env } from "./env";

export type Mail = { to: string; subject: string; text: string };
export type Mailer = (mail: Mail) => Promise<void>;

/** Resend in production; in development the message is printed, so nothing needs an e-mail domain. */
export function defaultMailer(env: Env): Mailer {
  if (!env.RESEND_API_KEY) return async (mail) => console.info(`[mail] ${mail.to}: ${mail.subject}\n${mail.text}`);
  return async (mail) => {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, ...mail }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  };
}
