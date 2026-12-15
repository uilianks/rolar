// One student's record: who they are, their belt and its history. The same form creates a record
// ("/alunos/novo") and edits one. Only the owner erases a record; someone who left is marked as such.
import { useState, type FormEvent } from "react";
import { useNavigate, useParams } from "react-router";

import { isOwner, useAcademy, useStudent, type Academy, type StudentDetail } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { dayLong } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { graduationInput, studentInput, type Belt } from "@/shared/domain";
import { BeltBar, Button, Confirm, Field, Loaded, Page } from "@/ui/kit";
import { BeltFields } from "@/ui/profile-fields";

/** Kids belts are offered when the birth date says the student is a minor. */
const birthYearOf = (birthDate: string) => (birthDate ? Number(birthDate.slice(0, 4)) : null);

/** The belt's history. Recording a graduation also changes the belt on the record. */
function Graduations({ path, student }: { path: string; student: StudentDetail }) {
  const t = useT();
  const today = useToday();
  const [belt, setBelt] = useState<Belt>(student.belt);
  const [stripes, setStripes] = useState(student.stripes);
  const [promotedOn, setPromotedOn] = useState(today);
  const [problem, setProblem] = useState<string | null>(null);
  const add = useSave((input: object) => api(`${path}/promotions`, { json: input }));
  const remove = useSave((id: string) => api(`${path}/promotions/${id}`, { method: "DELETE" }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, problem } = check(graduationInput, { belt, stripes, promotedOn }, t);
    setProblem(problem);
    if (input) add.mutate(input);
  };

  return (
    <section className="card" aria-labelledby="graduations-title">
      <h2 id="graduations-title">{t.students.graduations}</h2>
      {student.promotions.length ? (
        <ul className="notes">
          {student.promotions.map((p) => (
            <li key={p.id} className="note">
              <strong>
                {t.belt[p.belt]} · {t.students.stripes(p.stripes)}
              </strong>
              <BeltBar belt={p.belt} stripes={p.stripes} />
              <footer>
                <span>{dayLong(p.promotedOn)}</span>
                <button type="button" className="link" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>
                  {t.students.deleteGraduation}
                </button>
              </footer>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t.students.noGraduations}</p>
      )}
      <details className="more">
        <summary>{t.students.addGraduation}</summary>
        <form className="form" onSubmit={submit}>
          <BeltFields
            belt={belt}
            stripes={stripes}
            birthYear={birthYearOf(student.birthDate ?? "")}
            onChange={(next) => {
              setBelt(next.belt);
              setStripes(next.stripes);
            }}
          />
          <Field label={t.students.graduationDate} hint={t.students.graduationHint}>
            <input className="input" type="date" required max={today} value={promotedOn} onChange={(e) => setPromotedOn(e.target.value)} />
          </Field>
          {problem || add.error || remove.error ? (
            <p className="form-error" role="alert">
              {problem ?? errorText(add.error ?? remove.error)}
            </p>
          ) : null}
          <Button type="submit" kind="ghost" busy={add.isPending}>
            {t.students.addGraduation}
          </Button>
        </form>
      </details>
    </section>
  );
}

function Record({ a, student }: { a: Academy; student: StudentDetail | null }) {
  const t = useT();
  const navigate = useNavigate();
  const list = `/academia/${a.slug}/alunos`;
  const path = `/academies/${a.id}/students`;
  const [draft, setDraft] = useState({
    name: student?.name ?? "",
    belt: student?.belt ?? ("white" as Belt),
    stripes: student?.stripes ?? 0,
    birthDate: student?.birthDate ?? "",
    phone: student?.phone ?? "",
    active: student?.active ?? true,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [erasing, setErasing] = useState(false);
  const today = useToday();
  const save = useSave((input: object) =>
    api<{ id: string }>(student ? `${path}/${student.id}` : path, {
      method: student ? "PUT" : "POST",
      json: input,
    }),
  );
  const erase = useSave(() => api(`${path}/${student?.id}`, { method: "DELETE" }));

  const change = (patch: Partial<typeof draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setProblem(null);
    save.reset();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, problem } = check(studentInput, draft, t);
    setProblem(problem);
    // A new record goes back to the list, ready for the next one.
    if (input)
      save.mutate(input, {
        onSuccess: () => (student ? undefined : navigate(list)),
      });
  };

  const form = (
    <form className="form" onSubmit={submit}>
      <Field label={t.onboarding.name}>
        <input className="input" required maxLength={80} autoFocus={!student} value={draft.name} onChange={(e) => change({ name: e.target.value })} />
      </Field>
      <Field label={t.students.birthDate} hint={t.students.birthDateHint}>
        <input className="input" type="date" max={today} value={draft.birthDate} onChange={(e) => change({ birthDate: e.target.value })} />
      </Field>
      <BeltFields belt={draft.belt} stripes={draft.stripes} birthYear={birthYearOf(draft.birthDate)} onChange={change} />
      <Field label={t.students.phone} hint={t.students.phoneHint}>
        <input className="input" type="tel" autoComplete="off" maxLength={30} placeholder="+351 912 345 678" value={draft.phone} onChange={(e) => change({ phone: e.target.value })} />
      </Field>
      {student ? (
        <label className="toggle">
          <span>
            {t.students.trains}
            <small className="muted" style={{ display: "block" }}>
              {t.students.trainsHint}
            </small>
          </span>
          <input type="checkbox" checked={draft.active} onChange={(e) => change({ active: e.target.checked })} />
        </label>
      ) : null}
      {problem || save.error ? (
        <p className="form-error" role="alert">
          {problem ?? errorText(save.error)}
        </p>
      ) : null}
      <Button type="submit" block busy={save.isPending}>
        {student ? (save.isSuccess ? t.settings.saved : t.common.save) : t.students.create}
      </Button>
    </form>
  );

  return (
    <Page wide={!!student} title={student?.name ?? t.students.add} back={list}>
      {student ? (
        <div className="split split-upright">
          {form}
          <div className="stack">
            <Graduations path={`${path}/${student.id}`} student={student} />
            {isOwner(a) ? (
              <Button kind="quiet" onClick={() => setErasing(true)}>
                {t.students.erase}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        form
      )}
      <Confirm
        open={erasing}
        title={t.students.eraseTitle(student?.name ?? "")}
        text={t.students.eraseText}
        confirmLabel={t.students.erase}
        busy={erase.isPending}
        onConfirm={() =>
          erase.mutate(undefined, {
            onSuccess: () => navigate(list, { replace: true }),
            onError: () => setErasing(false),
          })
        }
        onClose={() => setErasing(false)}
      />
      {erase.error ? (
        <p className="form-error" role="alert">
          {errorText(erase.error)}
        </p>
      ) : null}
    </Page>
  );
}

export default function StudentPage() {
  const { id = "", studentId } = useParams();
  const academy = useAcademy(id);
  const student = useStudent(id, studentId);
  return (
    <Loaded query={academy}>
      {(a) =>
        studentId ? (
          // A new form per record, and again when a graduation changes its belt: the fields start from what is
          // stored, so saving the form cannot write the old belt back.
          <Loaded query={student}>{(s) => <Record key={`${s.id} ${s.belt} ${s.stripes}`} a={a} student={s} />}</Loaded>
        ) : (
          <Record a={a} student={null} />
        )
      }
    </Loaded>
  );
}
