// What the academy knows about a student beyond the record itself, on the student's page: how often they
// come, what they paid (for the owner, and for the student it is about) and the events they were in, with
// the medals. Read only: each of these is recorded where it happens (the roll call, the fees page, the event).
import type { ReactNode } from "react";
import { Link } from "react-router";

import { useBilling, usePayments, type BillingStudent, type OwnPayment, type StudentAttendance, type StudentEvent } from "@/lib/academy";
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

/** A payment, with the owner's note on it when the owner is the one reading. */
type PaymentRow = OwnPayment & { note?: string | null };

function PaymentLine({ p }: { p: PaymentRow }) {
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

/**
 * Where a student stands with the fees and when each payment was made. `standing` is missing for someone
 * who left (payments, but no fee to pay); `children`: what the owner can do about it.
 */
export function FeesCard({
  standing,
  paidBy,
  payments,
  children,
}: {
  standing?: Pick<BillingStudent, "plan" | "status" | "paidThrough" | "lateMonths">;
  paidBy?: string | null;
  payments?: PaymentRow[];
  children?: ReactNode;
}) {
  const t = useT();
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
            paidBy ? t.fees.paidBy(paidBy) : null,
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
      {children ? <div className="row-actions">{children}</div> : null}
    </section>
  );
}

/** The owner's side of it: read from everyone's fees, with the reminder to send and the way to record a payment. */
export function StudentFees({ academyId, academyName, studentId, feesPage }: { academyId: string; academyName: string; studentId: string; feesPage: string }) {
  const t = useT();
  // The overview lists who trains today: someone who left has payments but no standing.
  const everyone = useBilling(academyId).data?.students ?? [];
  const standing = everyone.find((m) => m.id === studentId);
  const payer = everyone.find((m) => m.id === standing?.payerId);
  return (
    <FeesCard standing={standing} paidBy={payer?.name} payments={usePayments(academyId, studentId).data}>
      {standing ? <FeeReminder academy={academyName} m={standing} family={everyone.filter((m) => m.payerId === standing.id)} /> : null}
      <Link className="btn btn-ghost btn-small" to={feesPage}>
        {t.fees.record}
      </Link>
    </FeesCard>
  );
}

const MEDALS = ["gold", "silver", "bronze"] as const;

/** The events the student was listed in, with the division and the result of each, and the medals counted. `base`: the academy's pages, for the staff, who open each event. */
export function StudentEvents({ events, base }: { events: StudentEvent[]; base?: string }) {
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
              {base ? (
                <Link className="link" to={`${base}/eventos/${e.id}`}>
                  {e.title}
                </Link>
              ) : (
                <strong>{e.title}</strong>
              )}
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
