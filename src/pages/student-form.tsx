// The form of a student's record: it creates one ("/alunos/novo") and edits one ("/alunos/:id/editar").
// Health data is asked only with the student's consent. Only the owner erases a record; someone who left
// is marked as such instead.
import { useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { isOwner, useAcademy, useStudent, useTrials, type Academy, type StudentDetail, type Trial } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { dayFull } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { studentInput, type Belt } from "@/shared/domain";
import { Button, Confirm, Field, Loaded, Page } from "@/ui/kit";
import { BeltFields } from "@/ui/profile-fields";

/** Kids belts are offered when the birth date says the student is a minor. */
const birthYearOf = (birthDate: string) => (birthDate ? Number(birthDate.slice(0, 4)) : null);

/** `trial`: the visitor's request this new record is made from; it gives the name and the phone, and is marked as joined on save. */
function StudentForm({ a, student, trial = null }: { a: Academy; student: StudentDetail | null; trial?: Trial | null }) {
  const t = useT();
  const navigate = useNavigate();
  const list = `/academia/${a.slug}/alunos`;
  const view = student ? `${list}/${student.id}` : trial ? `/academia/${a.slug}/experimentais` : list;
  const path = `/academies/${a.id}/students`;
  const [draft, setDraft] = useState({
    name: student?.name ?? trial?.name ?? "",
    belt: student?.belt ?? ("white" as Belt),
    stripes: student?.stripes ?? 0,
    birthDate: student?.birthDate ?? "",
    phone: student?.phone ?? trial?.phone ?? "",
    email: student?.email ?? "",
    emergencyName: student?.emergencyName ?? "",
    emergencyPhone: student?.emergencyPhone ?? "",
    joinedOn: student?.joinedOn ?? "",
    notes: student?.notes ?? "",
    healthConsent: !!student?.healthConsentOn,
    healthNotes: student?.healthNotes ?? "",
    active: student?.active ?? true,
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [erasing, setErasing] = useState(false);
  const today = useToday();
  const save = useSave((input: object) =>
    api<{ id: string }>(student ? `${path}/${student.id}` : trial ? `${path}?trial=${trial.id}` : path, {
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
    // A new record goes back to the list, ready for the next one; an edited one, or one made from a trial, to its page.
    if (input) save.mutate(input, { onSuccess: (saved) => navigate(trial ? `${list}/${saved.id}` : view) });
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
      <div className="cols-fit">
        <Field label={t.students.phone} hint={t.students.phoneHint}>
          <input className="input" type="tel" autoComplete="off" maxLength={30} placeholder="+351 912 345 678" value={draft.phone} onChange={(e) => change({ phone: e.target.value })} />
        </Field>
        <Field label={t.students.email} hint={t.students.emailHint}>
          <input className="input" type="email" autoComplete="off" maxLength={120} value={draft.email} onChange={(e) => change({ email: e.target.value })} />
        </Field>
      </div>
      <fieldset className="field">
        <legend className="field-label">{t.students.emergency}</legend>
        <div className="cols-fit">
          <Field label={t.students.emergencyName}>
            <input className="input" autoComplete="off" maxLength={80} value={draft.emergencyName} onChange={(e) => change({ emergencyName: e.target.value })} />
          </Field>
          <Field label={t.students.emergencyPhone}>
            <input className="input" type="tel" autoComplete="off" maxLength={30} placeholder="+351 912 345 678" value={draft.emergencyPhone} onChange={(e) => change({ emergencyPhone: e.target.value })} />
          </Field>
        </div>
        <small>{t.students.emergencyHint}</small>
      </fieldset>
      <Field label={t.students.joinedOn} hint={t.students.joinedOnHint}>
        <input className="input" type="date" max={today} value={draft.joinedOn} onChange={(e) => change({ joinedOn: e.target.value })} />
      </Field>
      <Field label={t.students.notes} hint={t.students.notesHint}>
        <textarea className="input" rows={3} maxLength={500} value={draft.notes} onChange={(e) => change({ notes: e.target.value })} />
      </Field>
      {/* Health data is sensitive: nothing about it is asked, or kept, without the student's consent. */}
      <label className="toggle">
        <span>
          {t.students.healthConsent}
          <small className="muted" style={{ display: "block" }}>
            {draft.healthConsent && student?.healthConsentOn ? t.students.healthConsentSince(dayFull(student.healthConsentOn)) : t.students.healthConsentHint}
          </small>
        </span>
        <input type="checkbox" checked={draft.healthConsent} onChange={(e) => change({ healthConsent: e.target.checked })} />
      </label>
      {draft.healthConsent ? (
        <Field label={t.students.healthNotes} hint={t.students.healthNotesHint}>
          <textarea className="input" rows={3} maxLength={1000} value={draft.healthNotes} onChange={(e) => change({ healthNotes: e.target.value })} />
        </Field>
      ) : student?.healthConsentOn ? (
        <p className="form-error" role="status">
          {t.students.healthConsentOff}
        </p>
      ) : null}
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
        {student ? t.common.save : t.students.create}
      </Button>
    </form>
  );

  return (
    <Page title={student ? t.students.editTitle : t.students.add} back={view}>
      {trial ? <p className="muted">{t.trials.fromTrial(trial.name)}</p> : null}
      {form}
      {student && isOwner(a) ? (
        <Button kind="quiet" onClick={() => setErasing(true)}>
          {t.students.erase}
        </Button>
      ) : null}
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

export default function StudentFormPage() {
  const { id = "", studentId } = useParams();
  const academy = useAcademy(id);
  const student = useStudent(id, studentId);
  // "?experimental=" comes from the trial classes' screen: the new record starts from that request.
  const trialId = useSearchParams()[0].get("experimental");
  const trials = useTrials(id, !studentId && !!trialId);
  return (
    <Loaded query={academy}>
      {(a) =>
        studentId ? (
          <Loaded query={student}>{(s) => <StudentForm a={a} student={s} />}</Loaded>
        ) : trialId ? (
          <Loaded query={trials}>{(list) => <StudentForm a={a} student={null} trial={list.find((r) => r.id === trialId && !r.studentId) ?? null} />}</Loaded>
        ) : (
          <StudentForm a={a} student={null} />
        )
      }
    </Loaded>
  );
}
