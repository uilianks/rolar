// One event of the academy: what, when and where, and the students going to it. The staff keep the
// list (at a competition, with each athlete's division) and, once it started, record the medals.
import { Pencil, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { useAcademy, useEvent, useStudents, type Academy, type AcademyEvent, type Attendee } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { dayLong, whenLong, ymd } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { RESULTS, type Result } from "@/shared/domain";
import { Button, Confirm, Field, Loaded, Page, PersonRow } from "@/ui/kit";

/** Puts one more student on the list: any active student who is not on it yet. */
function AddStudent({ a, e }: { a: Academy; e: AcademyEvent & { attendees: Attendee[] } }) {
  const t = useT();
  const students = useStudents(a.id).data ?? [];
  const [studentId, setStudentId] = useState("");
  const [category, setCategory] = useState("");
  const add = useSave(() =>
    api(`/academies/${a.id}/events/${e.id}/attendees/${studentId}`, {
      method: "PUT",
      json: { category },
    }),
  );
  const listed = new Set(e.attendees.map((p) => p.id));
  const free = students.filter((s) => s.active && !listed.has(s.id));

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    add.mutate(undefined, {
      onSuccess: () => {
        setStudentId("");
        setCategory("");
      },
    });
  };
  if (!free.length) return students.length ? <p className="muted">{t.event.allListed}</p> : null;
  return (
    <form className="form" onSubmit={submit}>
      <Field label={t.event.addStudent}>
        <select className="input" required value={studentId} onChange={(ev) => setStudentId(ev.target.value)}>
          <option value="">{t.event.pickStudent}</option>
          {free.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </Field>
      {e.kind === "competition" ? (
        <Field label={t.event.category} hint={t.event.categoryHint}>
          <input className="input" placeholder={t.event.categoryPlaceholder} maxLength={100} value={category} onChange={(ev) => setCategory(ev.target.value)} />
        </Field>
      ) : null}
      {add.error ? (
        <p className="form-error" role="alert">
          {errorText(add.error)}
        </p>
      ) : null}
      <Button type="submit" kind="ghost" busy={add.isPending} disabled={!studentId}>
        {t.event.add}
      </Button>
    </form>
  );
}

function View({ a, e }: { a: Academy; e: AcademyEvent & { attendees: Attendee[] } }) {
  const t = useT();
  const navigate = useNavigate();
  const competition = e.kind === "competition";
  const base = `/academia/${a.slug}`;
  const path = `/academies/${a.id}/events/${e.id}`;
  const [removing, setRemoving] = useState(false);
  const setResult = useSave(({ studentId, result }: { studentId: string; result: Result | null }) => api(`${path}/results/${studentId}`, { method: "PUT", json: { result } }));
  const drop = useSave((studentId: string) => api(`${path}/attendees/${studentId}`, { method: "DELETE" }));
  const remove = useSave(() => api(path, { method: "DELETE" }));

  const start = new Date(e.startsAt);
  const started = start <= new Date();
  const error = setResult.error ?? drop.error ?? remove.error;

  return (
    <Page
      wide
      title={e.title}
      back={`${base}/calendario?dia=${ymd(start)}`}
      action={
        <Link to={`${base}/eventos/${e.id}/editar`} className="icon-btn" aria-label={t.eventForm.editTitle}>
          <Pencil aria-hidden />
        </Link>
      }
    >
      <div className="split split-flip">
        <div className="stack">
          <p className="muted">
            {[t.eventKind[e.kind], whenLong(e.startsAt) + (e.endsAt ? ` ${t.event.until(whenLong(e.endsAt))}` : ""), e.location, e.signupUntil ? t.event.signupUntil(dayLong(e.signupUntil)) : null].filter(Boolean).join(" · ")}
          </p>
          {e.description ? <p className="pre">{e.description}</p> : null}
          {e.url ? (
            <a className="btn btn-ghost" href={e.url} target="_blank" rel="noreferrer">
              {competition ? t.event.competitionPage : t.event.openLink}
            </a>
          ) : null}
        </div>
        <div className="stack">
          {error ? (
            <p className="form-error" role="alert">
              {errorText(error)}
            </p>
          ) : null}

          <section className="card" aria-labelledby="attendees-title">
            <h2 id="attendees-title">{competition ? t.event.athletes(e.attendees.length) : t.event.goingList(e.attendees.length)}</h2>
            {e.attendees.length ? (
              <ul className="rows">
                {e.attendees.map((p) => (
                  <PersonRow key={p.id} person={p} meta={p.category}>
                    {competition && started ? (
                      <select
                        className="input"
                        aria-label={t.event.resultFor(t.event.result, p.name)}
                        value={p.result ?? ""}
                        disabled={setResult.isPending}
                        onChange={(ev) =>
                          setResult.mutate({
                            studentId: p.id,
                            result: (ev.target.value || null) as Result | null,
                          })
                        }
                      >
                        <option value="">{t.event.result}</option>
                        {RESULTS.map((r) => (
                          <option key={r} value={r}>
                            {t.result[r]}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <button type="button" className="icon-btn" aria-label={t.event.dropFromList(p.name)} disabled={drop.isPending} onClick={() => drop.mutate(p.id)}>
                      <X aria-hidden />
                    </button>
                  </PersonRow>
                ))}
              </ul>
            ) : (
              <p className="muted">{t.event.nobodyYet}</p>
            )}
            <AddStudent a={a} e={e} />
          </section>
        </div>
      </div>

      <Button kind="quiet" onClick={() => setRemoving(true)}>
        {t.event.delete}
      </Button>
      <Confirm
        open={removing}
        title={t.event.deleteTitle(e.title)}
        text={t.event.deleteText}
        confirmLabel={t.event.delete}
        busy={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => navigate(`${base}/calendario`, { replace: true }),
            onError: () => setRemoving(false),
          })
        }
        onClose={() => setRemoving(false)}
      />
    </Page>
  );
}

export default function EventPage() {
  const { id = "", eventId } = useParams();
  const academy = useAcademy(id);
  const event = useEvent(id, eventId);
  return <Loaded query={academy}>{(a) => <Loaded query={event}>{(e) => <View key={e.id} a={a} e={e} />}</Loaded>}</Loaded>;
}
