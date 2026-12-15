// The week's classes. Everyone sees them; coaches add, change and remove them, and open the roll call.
import { Pencil, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import { isStaff, useAcademy, useClasses, type Academy, type AcademyClass } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { lastWeekday } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { classInput, SESSION_KINDS, type ClassInput } from "@/shared/domain";
import { ClassRow } from "@/ui/academy-cards";
import { Button, Chips, Confirm, Field, Loaded, Page, Stepper } from "@/ui/kit";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

function ClassForm({ academyId, editing, onDone }: { academyId: string; editing: AcademyClass | null; onDone: () => void }) {
  const t = useT();
  const [d, setD] = useState<ClassInput>(
    editing ?? {
      weekday: 1,
      startTime: "19:00",
      durationMin: 60,
      title: "",
      kind: "gi",
      trial: true,
    },
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const path = `/academies/${academyId}/classes${editing ? `/${editing.id}` : ""}`;
  const save = useSave((input: ClassInput) => api(path, { method: editing ? "PUT" : "POST", json: input }));
  const remove = useSave(() => api(path, { method: "DELETE" }));
  const set = (patch: Partial<ClassInput>) => {
    setD((old) => ({ ...old, ...patch }));
    setProblem(null);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, problem } = check(classInput, d, t);
    setProblem(problem);
    if (input) save.mutate(input, { onSuccess: onDone });
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h2>{editing ? t.scheduleEdit.editClass : t.scheduleEdit.newClass}</h2>
      <Chips
        label={t.scheduleEdit.day}
        value={d.weekday}
        options={WEEKDAYS.map((value) => ({
          value,
          label: t.weekdayShort[value],
        }))}
        onChange={(weekday) => set({ weekday })}
      />
      <Field label={t.scheduleEdit.className}>
        <input className="input" placeholder={t.scheduleEdit.classNamePlaceholder} maxLength={60} value={d.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <div className="cols-2">
        <Field label={t.log.start}>
          <input className="input" type="time" required value={d.startTime} onChange={(e) => set({ startTime: e.target.value })} />
        </Field>
        <Stepper label={t.log.durationMin} value={d.durationMin} min={15} max={300} step={15} onChange={(durationMin) => set({ durationMin })} />
      </div>
      <Chips
        label={t.session.kind}
        value={d.kind}
        options={SESSION_KINDS.map((value) => ({
          value,
          label: t.sessionKind[value],
        }))}
        onChange={(kind) => set({ kind })}
      />
      <label className="toggle">
        <span>
          {t.scheduleEdit.trial}
          <small className="muted" style={{ display: "block" }}>
            {t.scheduleEdit.trialHint}
          </small>
        </span>
        <input type="checkbox" checked={d.trial} onChange={(e) => set({ trial: e.target.checked })} />
      </label>
      {problem || save.error || remove.error ? (
        <p className="form-error" role="alert">
          {problem ?? errorText(save.error ?? remove.error)}
        </p>
      ) : null}
      <div className="dialog-actions">
        <Button kind="ghost" onClick={onDone}>
          {t.common.cancel}
        </Button>
        <Button type="submit" busy={save.isPending}>
          {editing ? t.common.save : t.scheduleEdit.addClass}
        </Button>
      </div>
      {editing ? (
        <Button kind="quiet" onClick={() => setRemoving(true)}>
          {t.scheduleEdit.removeA11y(editing.title)}
        </Button>
      ) : null}
      <Confirm
        open={removing}
        title={t.scheduleEdit.removeTitle(d.title)}
        text={t.scheduleEdit.removeText}
        confirmLabel={t.common.remove}
        busy={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSuccess: onDone })}
        onClose={() => setRemoving(false)}
      />
    </form>
  );
}

function Week({ a }: { a: Academy }) {
  const t = useT();
  const staff = isStaff(a);
  const classes = useClasses(a.id);
  // "?nova" is the shortcut on the academy's first screen: the page opens on the form for a new class.
  const [editing, setEditing] = useState<AcademyClass | "new" | null>(useSearchParams()[0].has("nova") ? "new" : null);
  // Each class links to the roll call of its latest date, which changes with the day.
  const now = new Date(`${useToday()}T12:00:00`);
  return (
    <Page
      wide
      title={t.academy.schedule}
      back={`/academia/${a.slug}`}
      action={
        staff && !editing ? (
          <Button small icon={Plus} onClick={() => setEditing("new")}>
            {t.academy.addClasses}
          </Button>
        ) : null
      }
    >
      <p className="muted">{t.scheduleEdit.intro}</p>
      {staff && editing ? <ClassForm key={editing === "new" ? "new" : editing.id} academyId={a.id} editing={editing === "new" ? null : editing} onDone={() => setEditing(null)} /> : null}
      <Loaded query={classes}>
        {(list) =>
          list.length ? (
            <div className="days">
              {WEEKDAYS.filter((day) => list.some((c) => c.weekday === day)).map((day) => (
                <section key={day} className="stack" aria-labelledby={`day-${day}`}>
                  <h2 id={`day-${day}`}>{t.weekday[day]}</h2>
                  <ul className="rows">
                    {list
                      .filter((c) => c.weekday === day)
                      .map((c) => (
                        <ClassRow key={c.id} c={c}>
                          {staff ? (
                            <span className="row-actions">
                              <Link to={`/academia/${a.slug}/chamada/${c.id}/${lastWeekday(c.weekday, now)}`} className="btn btn-ghost btn-small">
                                {t.academy.rollCall}
                              </Link>
                              <button type="button" className="icon-btn" aria-label={`${t.scheduleEdit.editClass}: ${c.title}`} onClick={() => setEditing(c)}>
                                <Pencil aria-hidden />
                              </button>
                            </span>
                          ) : null}
                        </ClassRow>
                      ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <p className="muted">{t.academy.noSchedule}</p>
          )
        }
      </Loaded>
    </Page>
  );
}

export default function AcademySchedule() {
  const { id = "" } = useParams();
  const academy = useAcademy(id);
  return <Loaded query={academy}>{(a) => <Week a={a} />}</Loaded>;
}
