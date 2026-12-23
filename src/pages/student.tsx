// A student's page, to read: who they are and how to reach them, how often they come, their fees (for
// the owner), events and medals, the belt's history and (with the student's consent) how their body
// changes. What is on the record is changed on its own page, behind "Editar" (student-form.tsx); the
// history is recorded where it happens, and graduations and measurements right here.
//
// The student it is about opens the same page once signed in (the e-mail of their login is on the
// record): their own side of it, with their fees, and nothing to record, edit or delete.
import { Pencil } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router";

import { isOwner, isStaff, useAcademy, useMyAcademies, useOwnRecord, useStudent, type Academy, type Fees, type Measurement, type StudentRecord } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { ago, dayFull, dayLong, dayShort, decimal, monthYear } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { bmi, frozenIn, graduationInput, isMinor, measurementInput, nextRank, readyToGraduate, type Belt } from "@/shared/domain";
import { RankMeter } from "@/ui/academy-cards";
import { Trend } from "@/ui/charts";
import { BeltBar, Button, Chips, Field, Loaded, Page } from "@/ui/kit";
import { BeltFields } from "@/ui/profile-fields";
import { FeesCard, StudentClasses, StudentEvents, StudentFees } from "@/ui/student-history";

/** The belt's history. Recording a graduation also changes the belt on the record: `path` is the staff's way to do it, null for the student reading their own. */
function Graduations({ path, student }: { path: string | null; student: StudentRecord }) {
  const t = useT();
  const today = useToday();
  // The form starts from the step after the one held: that is the graduation there is to record.
  const next = nextRank(student.belt, student.stripes, !!student.birthDate && isMinor(Number(student.birthDate.slice(0, 4)))) ?? student;
  const [belt, setBelt] = useState<Belt>(next.belt);
  const [stripes, setStripes] = useState(next.stripes);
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
                {path ? (
                  <button type="button" className="link" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}>
                    {t.students.deleteGraduation}
                  </button>
                ) : null}
              </footer>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t.students.noGraduations}</p>
      )}
      {/* Open already for a student with the classes their belt asks for. */}
      {path ? (
        <details className="more" open={student.active && readyToGraduate(student.rank)}>
          <summary>{t.students.addGraduation}</summary>
          <form className="form" onSubmit={submit}>
            <BeltFields
              belt={belt}
              stripes={stripes}
              // Kids belts are offered when the birth date says the student is a minor.
              birthYear={student.birthDate ? Number(student.birthDate.slice(0, 4)) : null}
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
      ) : null}
    </section>
  );
}

/** What is followed over time, in the order shown, and its unit. BMI is worked out, never typed. */
const UNITS = { weightKg: "kg", heightCm: "cm", muscleKg: "kg", fatPct: "%", bmi: "" } as const;
type Measure = keyof typeof UNITS;
const MEASURES = Object.keys(UNITS) as Measure[];
const TYPED = MEASURES.filter((m) => m !== "bmi") as Exclude<Measure, "bmi">[];
const amount = (measure: Measure, value: number) => `${decimal(value)} ${UNITS[measure]}`.trim();

/** Oldest first, each day with its BMI. An adult's height is measured once: the latest on record stands in. */
function overTime(measurements: Measurement[]) {
  const rows = [...measurements].reverse();
  let height = rows.find((m) => m.heightCm != null)?.heightCm ?? null;
  return rows.map((m) => {
    height = m.heightCm ?? height;
    return { ...m, bmi: m.weightKg != null && height != null ? bmi(m.weightKg, height) : null };
  });
}

/** The body over time: what was measured each day, and how one measure moved. Kept only with the student's consent. `path`: as in Graduations. */
function Measurements({ path, student }: { path: string | null; student: StudentRecord }) {
  const t = useT();
  const today = useToday();
  const rows = overTime(student.measurements);
  const [measure, setMeasure] = useState<Measure>("weightKg");
  const [picked, setPicked] = useState<string | null>(null); // a day's id; the latest day while none is picked
  const [draft, setDraft] = useState({ measuredOn: today, weightKg: "", heightCm: "", muscleKg: "", fatPct: "" });
  const [problem, setProblem] = useState<string | null>(null);
  const add = useSave((input: object) => api(`${path}/measurements`, { json: input }));
  const remove = useSave((id: string) => api(`${path}/measurements/${id}`, { method: "DELETE" }));

  const taken = MEASURES.filter((m) => rows.some((r) => r[m] != null));
  const shown = taken.includes(measure) ? measure : taken[0];
  const points = shown ? rows.flatMap((r) => (r[shown] == null ? [] : [{ id: r.id, date: r.measuredOn, value: r[shown] }])) : [];
  const at = points.findIndex((p) => p.id === picked);
  const selected = at < 0 ? points.length - 1 : at;
  const point = points[selected];
  const moved = point ? point.value - points[0].value : 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const typed = (text: string) => (text.trim() ? Number(text.replace(",", ".")) : null);
    const { input, problem } = check(measurementInput, { measuredOn: draft.measuredOn, ...Object.fromEntries(TYPED.map((m) => [m, typed(draft[m])])) }, t);
    setProblem(problem);
    if (input) add.mutate(input, { onSuccess: () => setDraft({ measuredOn: today, weightKg: "", heightCm: "", muscleKg: "", fatPct: "" }) });
  };

  // Nothing measured, nothing for the student to read: asking for the consent and measuring is the staff's.
  if (!path && !rows.length) return null;
  return (
    <section className="card" aria-labelledby="measurements-title">
      <h2 id="measurements-title">{t.students.measurements}</h2>
      {!student.healthConsentOn ? (
        <p className="muted">{t.students.measurementsLocked}</p>
      ) : (
        <>
          {point && shown ? (
            <>
              <Chips label={t.students.measure} hideLabel value={shown} options={taken.map((m) => ({ value: m, label: t.students.measures[m] }))} onChange={setMeasure} />
              <div>
                <strong className="num">{amount(shown, point.value)}</strong>
                <div className="tile-note">
                  <span>{dayFull(point.date)}</span>
                  {selected > 0 ? <span>{t.students.since(`${moved > 0 ? "+" : moved < 0 ? "−" : ""}${amount(shown, Math.abs(moved))}`, dayShort(points[0].date))}</span> : null}
                </div>
              </div>
              {points.length > 1 ? (
                <Trend
                  label={t.students.trend(t.students.measures[shown], student.name)}
                  points={points}
                  selected={selected}
                  onSelect={(i) => setPicked(points[i].id)}
                  format={decimal}
                  describe={(i) => `${dayFull(points[i].date)}: ${amount(shown, points[i].value)}`}
                  ends={[dayShort(points[0].date), dayShort(points[points.length - 1].date)]}
                />
              ) : null}
              <details className="more">
                <summary>{t.students.allMeasurements}</summary>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">{t.students.measuredOn}</th>
                        {MEASURES.map((m) => (
                          <th key={m} scope="col">
                            {t.students.measures[m]}
                          </th>
                        ))}
                        <td />
                      </tr>
                    </thead>
                    <tbody>
                      {[...rows].reverse().map((r) => (
                        <tr key={r.id}>
                          <th scope="row">{dayShort(r.measuredOn)}</th>
                          {MEASURES.map((m) => (
                            <td key={m}>{r[m] == null ? "–" : amount(m, r[m])}</td>
                          ))}
                          <td>
                            {path ? (
                              <button type="button" className="link" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}>
                                {t.students.deleteMeasurement}
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </>
          ) : (
            <p className="muted">{t.students.noMeasurements}</p>
          )}
          {path ? (
            <details className="more">
              <summary>{t.students.addMeasurement}</summary>
              <form className="form" onSubmit={submit}>
                <Field label={t.students.measuredOn}>
                  <input className="input" type="date" required max={today} value={draft.measuredOn} onChange={(e) => setDraft({ ...draft, measuredOn: e.target.value })} />
                </Field>
                <fieldset className="field">
                  <legend className="sr-only">{t.students.measurements}</legend>
                  <div className="cols-2">
                    {TYPED.map((m) => (
                      <Field key={m} label={`${t.students.measures[m]} (${UNITS[m]})`}>
                        <input className="input" inputMode="decimal" autoComplete="off" maxLength={6} value={draft[m]} onChange={(e) => setDraft({ ...draft, [m]: e.target.value })} />
                      </Field>
                    ))}
                  </div>
                  <small>{t.students.measurementHint}</small>
                </fieldset>
                {problem || add.error || remove.error ? (
                  <p className="form-error" role="alert">
                    {problem ?? errorText(add.error ?? remove.error)}
                  </p>
                ) : null}
                <Button type="submit" kind="ghost" busy={add.isPending}>
                  {t.students.addMeasurement}
                </Button>
              </form>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}

const phoneLink = (phone: string) => (
  <a className="link" href={`tel:${phone.replace(/[^+\d]/g, "")}`}>
    {phone}
  </a>
);

/** Who the student is, how far they are from the next stripe or belt and how to reach them: what is on the record, without the form. `rulesPage`: where the staff set what each belt asks for. */
function Summary({ student, rulesPage }: { student: StudentRecord; rulesPage?: string }) {
  const t = useT();
  const month = useToday().slice(0, 7);
  const frozen = student.active && frozenIn(student, month);
  const facts: [string, ReactNode][] = [
    [t.students.birthDate, student.birthDate ? dayFull(student.birthDate) : null],
    [t.students.phone, student.phone ? phoneLink(student.phone) : null],
    [
      t.students.email,
      student.email ? (
        <a className="link" href={`mailto:${student.email}`}>
          {student.email}
        </a>
      ) : null,
    ],
    // One tap to call, for when it is needed in a hurry.
    [
      t.students.emergency,
      student.emergencyName || student.emergencyPhone ? (
        <>
          {student.emergencyName} {student.emergencyPhone ? phoneLink(student.emergencyPhone) : null}
        </>
      ) : null,
    ],
    [t.students.joinedOn, dayFull(student.joinedOn ?? student.createdAt.slice(0, 10))],
    [t.students.checkInCode, student.checkInCode ? <span title={t.students.checkInCodeHint}>{student.checkInCode}</span> : null],
    [t.students.frozen, frozen && student.frozenFrom ? t.fees.frozenRange(monthYear(student.frozenFrom), student.frozenUntil ? monthYear(student.frozenUntil) : null) : null],
    [t.students.notes, student.notes],
    [t.students.healthNotes, student.healthNotes],
  ];
  return (
    <section className="card" aria-label={t.students.record}>
      <div className="note">
        <strong>
          {t.belt[student.belt]} · {t.students.stripes(student.stripes)}
        </strong>
        <BeltBar belt={student.belt} stripes={student.stripes} />
        {student.active ? null : <small className="badge">{student.leftOn ? t.students.leftOn(dayFull(student.leftOn)) : t.students.notTraining}</small>}
        {frozen ? <small className="badge">{t.students.frozenBadge}</small> : null}
      </div>
      {student.active ? (
        <div className="note">
          <RankMeter belt={student.belt} stripes={student.stripes} progress={student.rank} />
          <p className="muted">
            {student.rank.needed ? "" : `${t.graduation.classes(student.rank.classes)} ${t.graduation.inRank}. `}
            {student.rank.since ? t.graduation.lastGraduation(dayFull(student.rank.since), ago(student.rank.since)) : t.graduation.fromStart}{" "}
            {rulesPage ? (
              <Link className="link" to={rulesPage}>
                {t.graduation.rules}
              </Link>
            ) : null}
          </p>
        </div>
      ) : null}
      <dl className="facts">
        {facts.map(([name, value]) =>
          value ? (
            <div key={name} style={{ display: "contents" }}>
              <dt>{name}</dt>
              <dd className="pre">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
    </section>
  );
}

/** `fees`: the student's own, when it is they who read the record. */
function Overview({ a, student, fees }: { a: Academy; student: StudentRecord; fees?: Fees }) {
  const t = useT();
  const base = `/academia/${a.slug}`;
  const staff = isStaff(a);
  const path = staff ? `/academies/${a.id}/students/${student.id}` : null;
  return (
    <Page
      wide
      title={student.name}
      back={staff ? `${base}/alunos` : base}
      action={
        staff ? (
          <Link to={`${base}/alunos/${student.id}/editar`} className="btn btn-ghost btn-small">
            <Pencil aria-hidden />
            {t.students.edit}
          </Link>
        ) : null
      }
    >
      <div className="split split-upright">
        <div className="stack">
          <Summary student={student} rulesPage={staff ? `${base}/graduacao` : undefined} />
          <StudentClasses attendance={student.attendance} />
          {isOwner(a) ? <StudentFees academyId={a.id} academyName={a.name} studentId={student.id} feesPage={`${base}/mensalidades`} /> : null}
          {fees ? <FeesCard standing={fees} paidBy={fees.paidBy} payments={fees.payments} /> : null}
        </div>
        <div className="stack">
          <StudentEvents events={student.events} base={staff ? base : undefined} />
          <Graduations path={path} student={student} />
          <Measurements path={path} student={student} />
        </div>
      </div>
    </Page>
  );
}

export default function StudentPage() {
  const { id = "", studentId } = useParams();
  // The staff open the record whole; anyone else is the student it is about, or is told it is not found.
  const staff = useMyAcademies().some((m) => m.academy.id === id || m.academy.slug === id);
  const academy = useAcademy(id);
  const whole = useStudent(id, staff ? studentId : undefined);
  const own = useOwnRecord(staff ? undefined : studentId);
  return (
    <Loaded query={academy}>
      {(a) =>
        staff ? (
          // Mounted again when a graduation changes the belt: the form to record the next one starts from it.
          <Loaded query={whole}>{(s) => <Overview key={`${s.id} ${s.belt} ${s.stripes}`} a={a} student={s} />}</Loaded>
        ) : (
          <Loaded query={own}>{(s) => <Overview a={a} student={s} fees={s.fees} />}</Loaded>
        )
      }
    </Loaded>
  );
}
