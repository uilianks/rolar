// An academy's public page (/a/:slug), open to anyone who has the address: who the academy is, the
// classes a visitor can try in the next two weeks, and the form that asks for one. No account, no menu.
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";

import { usePublicPage, type PublicPage, type TrialSlot } from "@/lib/academy";
import { api, ApiError, errorText } from "@/lib/api";
import { dayLong, duration } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { tz, useSave } from "@/lib/queries";
import { TRIAL_KEPT_DAYS, trialInput } from "@/shared/domain";
import { Location } from "@/ui/academy-cards";
import { Button, Field, Loaded, useTitle } from "@/ui/kit";

const EMPTY = { slot: "", name: "", phone: "", note: "", website: "" };
/** The days shown at first: with two weeks of classes in sight, the form would be a long way down. */
const FIRST_DAYS = 4;
const keyOf = (s: TrialSlot) => `${s.classId} ${s.date}`;

export function PublicFoot({ others }: { others?: boolean }) {
  const t = useT();
  return (
    <footer className="public-foot">
      {others ? (
        <Link className="link" to="/a">
          {t.trialPage.others}
        </Link>
      ) : null}
      <Link className="link" to="/entrar">
        {t.trialPage.forAcademies}
      </Link>
      <small className="muted">{t.trialPage.madeWith}</small>
    </footer>
  );
}

function TrialForm({ page }: { page: PublicPage }) {
  const t = useT();
  const { academy, slots } = page;
  const [draft, setDraft] = useState(EMPTY);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<TrialSlot | null>(null);
  const [allDays, setAllDays] = useState(false);
  const send = useSave((input: object) => api(`/public/academies/${academy.slug}/trials?tz=${tz}`, { json: input }));
  const change = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblem(null);
    send.reset();
  };
  const chosen = slots.find((s) => keyOf(s) === draft.slot);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!chosen) return setProblem(t.trialPage.choose);
    const { input, problem } = check(trialInput, { ...draft, classId: chosen.classId, date: chosen.date }, t);
    setProblem(problem);
    if (input) send.mutate(input, { onSuccess: () => setSent(chosen) });
  };

  if (sent)
    return (
      <div className="notice" role="status">
        <strong>{t.trialPage.sentTitle}</strong>
        <p>{t.trialPage.sentText(academy.name, dayLong(sent.date), sent.startTime)}</p>
        <Button
          kind="ghost"
          small
          onClick={() => {
            setSent(null);
            setDraft(EMPTY);
          }}
        >
          {t.trialPage.another}
        </Button>
      </div>
    );
  if (!slots.length) return <p className="notice">{t.trialPage.noSlots}</p>;

  const days = [...new Set(slots.map((s) => s.date))];
  return (
    <form className="card form" onSubmit={submit}>
      <fieldset className="field">
        <legend>{t.trialPage.pick}</legend>
        <div className="stack">
          {days.slice(0, allDays ? undefined : FIRST_DAYS).map((date) => (
            <div key={date} className="slot-day">
              <strong>{dayLong(date)}</strong>
              <ul className="checklist slots">
                {slots
                  .filter((s) => s.date === date)
                  .map((s) => (
                    <li key={keyOf(s)}>
                      <label>
                        <span className="row-body">
                          <span className="row-title">
                            {s.startTime} · {s.title}
                          </span>
                          <span className="row-meta">{[t.sessionKind[s.kind], duration(s.durationMin)].join(" · ")}</span>
                        </span>
                        <input type="radio" name="slot" checked={draft.slot === keyOf(s)} onChange={() => change({ slot: keyOf(s) })} />
                      </label>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {!allDays && days.length > FIRST_DAYS ? (
            <button type="button" className="link" onClick={() => setAllDays(true)}>
              {t.trialPage.moreDays}
            </button>
          ) : null}
        </div>
      </fieldset>
      <Field label={t.trialPage.name} hint={t.trialPage.nameHint}>
        <input className="input" required maxLength={80} autoComplete="name" value={draft.name} onChange={(e) => change({ name: e.target.value })} />
      </Field>
      <Field label={t.trialPage.phone} hint={t.trialPage.phoneHint}>
        <input className="input" type="tel" required maxLength={30} autoComplete="tel" placeholder="+351 912 345 678" value={draft.phone} onChange={(e) => change({ phone: e.target.value })} />
      </Field>
      <Field label={t.trialPage.note} hint={t.trialPage.noteHint}>
        <textarea className="input" rows={2} maxLength={300} value={draft.note} onChange={(e) => change({ note: e.target.value })} />
      </Field>
      {/* A trap for robots: people never see or reach this field, so whatever fills it in is not a person. */}
      <div className="trap" aria-hidden>
        <label>
          {t.trialPage.trap}
          <input tabIndex={-1} autoComplete="off" value={draft.website} onChange={(e) => change({ website: e.target.value })} />
        </label>
      </div>
      {problem || send.error ? (
        <p className="form-error" role="alert">
          {problem ?? errorText(send.error)}
        </p>
      ) : null}
      <Button type="submit" block busy={send.isPending}>
        {t.trialPage.send}
      </Button>
      <small className="muted">
        {t.trialPage.privacy(academy.name, TRIAL_KEPT_DAYS)}{" "}
        <Link className="link" to="/privacidade">
          {t.legal.privacyTitle}
        </Link>
      </small>
    </form>
  );
}

function View({ page }: { page: PublicPage }) {
  const t = useT();
  const { academy } = page;
  useTitle(`${t.trialPage.title} · ${academy.name}`);
  return (
    <div className="page">
      <header className="public-head">
        <small>{t.trialPage.title}</small>
        <h1>{academy.name}</h1>
        <p className="muted">{[academy.affiliation, academy.city].filter(Boolean).join(" · ")}</p>
      </header>
      <p>{t.trialPage.intro(academy.name)}</p>
      <TrialForm page={page} />
      <Location a={academy} />
      <PublicFoot others />
    </div>
  );
}

function Missing() {
  const t = useT();
  useTitle(t.trialPage.notFound);
  return (
    <div className="state">
      <h1>{t.trialPage.notFound}</h1>
      <p className="muted">{t.trialPage.notFoundText}</p>
      <Link to="/a" className="btn btn-primary">
        {t.trialPage.others}
      </Link>
    </div>
  );
}

export default function TrialPage() {
  const { slug = "" } = useParams();
  const page = usePublicPage(slug);
  return <main className="public">{page.error instanceof ApiError && page.error.status === 404 ? <Missing /> : <Loaded query={page}>{(data) => <View page={data} />}</Loaded>}</main>;
}
