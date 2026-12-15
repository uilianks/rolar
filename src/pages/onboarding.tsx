// First visit after login: the profile, on one screen.
import { useState, type FormEvent } from "react";

import { api, errorText } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useLeave, useSave } from "@/lib/queries";
import { MIN_AGE } from "@/shared/domain";
import { Button, Field, useTitle } from "@/ui/kit";
import { checkProfile, ProfileFields, suggestUsername, type ProfileDraft } from "@/ui/profile-fields";

export default function Onboarding() {
  const t = useT();
  useTitle(t.nav.profile);
  const [draft, setDraft] = useState<ProfileDraft>({ name: "", username: "", belt: "white", stripes: 0 });
  // Until the person edits the username, it follows the name.
  const [ownUsername, setOwnUsername] = useState(false);
  const [birthYear, setBirthYear] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const year = Number(birthYear);
  const thisYear = new Date().getFullYear();

  const create = useSave((input: object) => api("/me/profile", { json: input }));
  const signOut = useLeave(() => api("/auth/sign-out", { json: {} }));

  const change = (patch: Partial<ProfileDraft>) => {
    if (patch.username !== undefined) setOwnUsername(true);
    setDraft((d) => ({ ...d, ...patch, ...(patch.name !== undefined && !ownUsername ? { username: suggestUsername(patch.name) } : {}) }));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, problem } = checkProfile(draft, t);
    setProblem(problem);
    if (input) create.mutate({ ...input, birthYear: year });
  };

  return (
    <main className="onboarding page">
      <header className="between">
        <span className="wordmark">Rolar</span>
        <Button kind="quiet" busy={signOut.isPending} onClick={() => signOut.mutate()}>
          {t.onboarding.signOut}
        </Button>
      </header>
      <h1>{t.onboarding.nameTitle}</h1>
      <form className="form" onSubmit={submit}>
        <ProfileFields draft={draft} birthYear={year >= 1900 ? year : null} onChange={change} />
        <Field label={t.onboarding.birthYear} hint={t.onboarding.birthYearHint}>
          <input className="input" inputMode="numeric" autoComplete="bday-year" required pattern="\d{4}" min={1900} max={thisYear - MIN_AGE} placeholder="1995" value={birthYear} onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, "").slice(0, 4))} />
        </Field>
        {problem || create.error ? (
          <p className="form-error" role="alert">
            {problem ?? errorText(create.error)}
          </p>
        ) : null}
        <Button type="submit" block busy={create.isPending}>
          {t.onboarding.start}
        </Button>
      </form>
    </main>
  );
}
