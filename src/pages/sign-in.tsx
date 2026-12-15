// Login without a password: a 6-digit code by e-mail, or Google when the server has it configured.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";

import { api, ApiError } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useMe } from "@/lib/queries";
import { Button, Field, useTitle } from "@/ui/kit";

export default function SignIn() {
  const t = useT();
  useTitle(t.signIn.title);
  const me = useMe();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const config = useQuery({ queryKey: ["config"], queryFn: () => api<{ googleLogin: boolean }>("/config"), staleTime: Infinity });

  const send = useMutation({
    mutationFn: (to: string) => api("/auth/email-otp/send-verification-otp", { json: { email: to, type: "sign-in" } }),
    onSuccess: (_, to) => {
      setSentTo(to);
      setCode("");
    },
  });
  const verify = useMutation({
    mutationFn: (otp: string) => api("/auth/sign-in/email-otp", { json: { email: sentTo, otp } }),
    onSuccess: () => client.invalidateQueries(),
  });
  const google = useMutation({
    mutationFn: () => api<{ url: string }>("/auth/sign-in/social", { json: { provider: "google", callbackURL: location.origin + destination, errorCallbackURL: `${location.origin}/entrar?erro=google` } }),
    onSuccess: ({ url }) => location.assign(url),
  });

  // Back to where the person was headed (a check-in QR, a shared link); only ever a path of this site.
  const next = params.get("next");
  const destination = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (me.isSuccess) return <Navigate to={destination} replace />;

  const explain = (error: unknown, fallback: string) => {
    if (!(error instanceof ApiError)) return t.app.offline;
    if (error.status === 429) return t.signIn.rateLimited;
    if (error.code === "ACCOUNT_SUSPENDED") return t.signIn.suspended(error.message);
    return (t.signIn.errors as Record<string, string>)[error.code ?? ""] ?? fallback;
  };
  const problem = verify.error
    ? explain(verify.error, t.signIn.failed)
    : send.error
      ? explain(send.error, t.signIn.sendFailed)
      : google.error || params.get("erro") === "google"
        ? t.signIn.googleFailedRetry
        : null;

  const submitEmail = (e: FormEvent) => {
    e.preventDefault();
    send.mutate(email.trim().toLowerCase());
  };
  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    verify.mutate(code);
  };
  const typeCode = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    // The sixth digit sends the code: no extra tap, and pasting or the keyboard's suggestion just works.
    if (digits.length === 6 && digits !== code && !verify.isPending) verify.mutate(digits);
  };

  return (
    <main className="auth">
      <div className="auth-head">
        <span className="wordmark">Rolar</span>
        <p className="muted">{t.app.tagline}</p>
      </div>
      {sentTo ? (
        <form className="card auth-card form" onSubmit={submitCode}>
          <h1>{t.signIn.checkEmail}</h1>
          <p className="muted">
            {t.signIn.codeSentBefore}
            <strong>{sentTo}</strong>
            {t.signIn.codeSentAfter}
          </p>
          <Field label={t.signIn.code}>
            <input className="input input-code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" required autoFocus value={code} onChange={(e) => typeCode(e.target.value)} />
          </Field>
          {problem ? (
            <p className="form-error" role="alert">
              {problem}
            </p>
          ) : null}
          <Button type="submit" block busy={verify.isPending}>
            {t.signIn.enter}
          </Button>
          <div className="between">
            <Button kind="quiet" busy={send.isPending} onClick={() => send.mutate(sentTo)}>
              {t.signIn.resend}
            </Button>
            <Button
              kind="quiet"
              onClick={() => {
                setSentTo(null);
                verify.reset();
              }}
            >
              {t.signIn.otherEmail}
            </Button>
          </div>
        </form>
      ) : (
        <form className="card auth-card form" onSubmit={submitEmail}>
          <h1>{t.signIn.title}</h1>
          <p className="muted">{config.data?.googleLogin ? t.signIn.subtitleGoogle : t.signIn.subtitle}</p>
          {config.data?.googleLogin ? (
            <>
              <Button kind="ghost" block busy={google.isPending} onClick={() => google.mutate()}>
                {t.signIn.google}
              </Button>
              <span className="divider">{t.signIn.or}</span>
            </>
          ) : null}
          <Field label={t.signIn.email}>
            <input className="input" type="email" autoComplete="email" required placeholder={t.signIn.emailPlaceholder} value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {problem ? (
            <p className="form-error" role="alert">
              {problem}
            </p>
          ) : null}
          <Button type="submit" block busy={send.isPending}>
            {t.signIn.sendCode}
          </Button>
          <small>
            {t.signIn.consentBefore}
            <Link to="/termos">{t.legal.termsTitle}</Link>
            {t.signIn.consentAnd}
            <Link to="/privacidade">{t.legal.privacyTitle}</Link>
            {t.signIn.consentAfter}
          </small>
        </form>
      )}
    </main>
  );
}
