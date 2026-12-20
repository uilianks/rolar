// What the academy knows about a student beyond the record itself, on the student's page: how often they
// come, what they paid (the owner alone sees it) and the events they were in, with the medals. Read only:
// each of these is recorded where it happens (the roll call, the fees page, the event).
import { Link } from "react-router";

import { useBilling, usePayments, type Payment, type StudentAttendance, type StudentEvent } from "@/lib/academy";
import { dateFmt, dayFull, money, monthYear } from "@/lib/format";
import { useT } from "@/lib/i18n";

import { FeeReminder, StatusBadge } from "./academy-cards";

/** The classes the student comes to, date by date: there or missed. */
export function StudentClasses({ attendance }: { attendance: StudentAttendance }) {
  const t = useT();
  const came = attendance.sessions.filter((x) => x.present).length;
  const day = dateFmt({ weekday: "short", day: "2-digit", month: "2-digit" });
  return (
    <section className="card" aria-labelledby="classes-title">
      <h2 id="classes-title">{t.students.classes}</h2>
      {attendance.last ? (
        <>
          <div className="tiles">
            {[
              [came, t.students.came],
              [attendance.sessions.length - came, t.students.missed],
              [attendance.total, t.students.everCame],
            ].map(([n, label]) => (
              <div key={label} className="tile">
                <span className="num">{n}</span>
                <span className="eyebrow">{label}</span>
              </div>
            ))}
          </div>
          <p className="muted">
            {t.students.classesHint(attendance.weeks)} {t.students.lastCame(dayFull(attendance.last))}
          </p>
          {attendance.sessions.length ? (
            <details className="more">
              <summary>{t.students.classByClass}</summary>
              <ul className="lines">
                {attendance.sessions.map((x) => (
                  <li key={`${x.classId}/${x.date}`}>
                    <span>
                      {day.format(new Date(`${x.date}T12:00:00`))} · {x.startTime} {x.title}
                    </span>
                    <small className={`badge${x.present ? " badge-ok" : ""}`}>{x.present ? t.students.present : t.students.absent}</small>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : (
        <p className="muted">{t.students.neverCame}</p>
      )}
    </section>
  );
}

function PaymentLine({ p }: { p: Payment }) {
  const t = useT();
  return (
    <li className="note">
      <strong>
        {money(p.amountCents)} · {monthYear(p.coversFrom)}
        {p.months > 1 ? ` (${t.academyCards.months(p.months)})` : ""}
      </strong>
      <footer>
        <span>{[t.students.paidOn(dayFull(p.paidOn)), t.paymentMethod[p.method], p.note].filter(Boolean).join(" · ")}</span>
      </footer>
    </li>
  );
}

/** Where the student stands with the fees and when each payment was made. Rendered for the owner only. */
export function StudentFees({ academyId, academyName, studentId, feesPage }: { academyId: string; academyName: string; studentId: string; feesPage: string }) {
  const t = useT();
  // The overview lists who trains today: someone who left has payments but no standing.
  const everyone = useBilling(academyId).data?.students ?? [];
  const standing = everyone.find((m) => m.id === studentId);
  const payer = everyone.find((m) => m.id === standing?.payerId);
  const payments = usePayments(academyId, studentId).data;
  const RECENT = 3; // the last quarter at a glance; the rest one tap away
  return (
    <section className="card" aria-labelledby="fees-title">
      <h2 id="fees-title">{t.academy.fees}</h2>
      {standing ? (
        <p>
          <StatusBadge status={standing.status} />{" "}
          {[
            standing.plan ? `${standing.plan.name} · ${standing.plan.priceCents ? money(standing.plan.priceCents) : t.billingStatus.exempt}` : null,
            standing.lateMonths ? t.finance.lateMonths(standing.lateMonths) : null,
            standing.paidThrough ? t.academyCards.paidThrough(monthYear(standing.paidThrough)) : null,
            payer ? t.fees.paidBy(payer.name) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}
      {payments?.length ? (
        <>
          <ul className="notes">
            {payments.slice(0, RECENT).map((p) => (
              <PaymentLine key={p.id} p={p} />
            ))}
          </ul>
          {payments.length > RECENT ? (
            <details className="more">
              <summary>{t.students.olderPayments(payments.length - RECENT)}</summary>
              <ul className="notes">
                {payments.slice(RECENT).map((p) => (
                  <PaymentLine key={p.id} p={p} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : payments ? (
        <p className="muted">{t.fees.noPayments}</p>
      ) : null}
      <div className="row-actions">
        {standing ? <FeeReminder academy={academyName} m={standing} family={everyone.filter((m) => m.payerId === standing.id)} /> : null}
        <Link className="btn btn-ghost btn-small" to={feesPage}>
          {t.fees.record}
        </Link>
      </div>
    </section>
  );
}

const MEDALS = ["gold", "silver", "bronze"] as const;

/** The events the student was listed in, with the division and the result of each, and the medals counted. */
export function StudentEvents({ events, base }: { events: StudentEvent[]; base: string }) {
  const t = useT();
  const count = (medal: (typeof MEDALS)[number]) => events.filter((e) => e.result === medal).length;
  return (
    <section className="card" aria-labelledby="events-title">
      <h2 id="events-title">{t.students.events}</h2>
      {events.some((e) => e.result && e.result !== "participated") ? (
        <div className="tiles">
          {MEDALS.map((medal) => (
            <div key={medal} className="tile">
              <span className="num">{count(medal)}</span>
              <span className="eyebrow">{t.result[medal]}</span>
            </div>
          ))}
        </div>
      ) : null}
      {events.length ? (
        <ul className="notes">
          {events.map((e) => (
            <li key={e.id} className="note">
              <Link className="link" to={`${base}/eventos/${e.id}`}>
                {e.title}
              </Link>
              <footer>
                <span>{[dayFull(e.startsAt.slice(0, 10)), t.eventKind[e.kind], e.category].filter(Boolean).join(" · ")}</span>
                {e.result ? <small className={`badge${e.result === "participated" ? "" : " badge-ok"}`}>{t.result[e.result]}</small> : null}
              </footer>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t.students.noEvents}</p>
      )}
    </section>
  );
}
