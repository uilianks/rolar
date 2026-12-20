// Who paid and who owes, for the academy's owner: plans, each student's payments, who pays for whom in a
// family, memberships on hold and the month as a spreadsheet. A record only: the app never charges anyone
// or moves money.
import { Download } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router";

import { useAcademy, useBilling, usePayments, type Billing, type BillingStudent, type Plan } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { dayLong, listOf, money, monthYear, toCents } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { addMonths, freezeInput, PAYMENT_METHODS, paymentInput, planInput, type PaymentMethod } from "@/shared/domain";
import { FeeReminder, StatusBadge } from "@/ui/academy-cards";
import { Avatar, Button, Chips, Confirm, Field, Loaded, Page, Stepper } from "@/ui/kit";

const planLabel = (p: Plan, exempt: string) => `${p.name} · ${p.priceCents ? money(p.priceCents) : exempt}`;

/** Who pays for the student, in a family, and the membership on hold for some months. */
function Membership({ academyId, m, all }: { academyId: string; m: BillingStudent; all: BillingStudent[] }) {
  const t = useT();
  const month = useToday().slice(0, 7);
  const [from, setFrom] = useState(month);
  const [until, setUntil] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const path = `/academies/${academyId}/students/${m.id}`;
  const setPayer = useSave((payerId: string | null) => api(`${path}/payer`, { method: "PATCH", json: { payerId } }));
  const freeze = useSave((input: object) => api(`${path}/freeze`, { method: "PUT", json: input }));
  const unfreeze = useSave(() => api(`${path}/freeze`, { method: "DELETE" }));
  const paysFor = all.filter((x) => x.payerId === m.id);
  // A hold still to end: running now, or set for a month to come.
  const heldFrom = m.frozenFrom && (!m.frozenUntil || m.frozenUntil >= month) ? m.frozenFrom : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { input, problem } = check(freezeInput, { from, until: until || null }, t);
    setProblem(problem);
    if (input) freeze.mutate(input);
  };
  const error = problem ?? (setPayer.error || freeze.error || unfreeze.error ? errorText(setPayer.error ?? freeze.error ?? unfreeze.error) : null);

  return (
    <>
      {paysFor.length ? (
        // One level only: whoever pays for others is not paid for by someone.
        <p className="muted">{t.fees.payerLocked(listOf(paysFor.map((x) => x.name)))}</p>
      ) : (
        <Field label={t.fees.payer} hint={t.fees.payerHint}>
          <select className="input" value={m.payerId ?? ""} disabled={setPayer.isPending} onChange={(e) => setPayer.mutate(e.target.value || null)}>
            <option value="">{t.fees.payerSelf}</option>
            {all
              .filter((x) => x.id !== m.id && !x.payerId)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </Field>
      )}
      {heldFrom ? (
        <div className="between">
          <span>{t.fees.frozenRange(monthYear(heldFrom), m.frozenUntil ? monthYear(m.frozenUntil) : null)}</span>
          <Button kind="ghost" small busy={unfreeze.isPending} onClick={() => unfreeze.mutate()}>
            {t.fees.unfreeze}
          </Button>
        </div>
      ) : (
        <details className="more">
          <summary>{t.fees.freeze}</summary>
          <form className="form" onSubmit={submit}>
            <div className="cols-2">
              <Field label={t.fees.freezeFrom}>
                <input className="input" type="month" required placeholder="2026-01" value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field label={t.fees.freezeUntil}>
                <input className="input" type="month" placeholder="2026-03" min={from} value={until} onChange={(e) => setUntil(e.target.value)} />
              </Field>
            </div>
            <p className="muted">{t.fees.freezeHint}</p>
            <Button type="submit" kind="ghost" busy={freeze.isPending}>
              {t.fees.freeze}
            </Button>
          </form>
        </details>
      )}
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** One student, opened: their plan, who pays, a hold, a payment to record and what they paid so far. */
function Panel({ academyId, m, plans, all }: { academyId: string; m: BillingStudent; plans: Plan[]; all: BillingStudent[] }) {
  const t = useT();
  const today = useToday();
  const payments = usePayments(academyId, m.id);
  const [amount, setAmount] = useState(m.plan ? String(m.plan.priceCents / 100) : "");
  const [paidOn, setPaidOn] = useState(today);
  const [coversFrom, setCoversFrom] = useState(m.paidThrough ? addMonths(m.paidThrough, 1) : today.slice(0, 7));
  const [months, setMonths] = useState(m.plan?.periodMonths ?? 1);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const setPlan = useSave((planId: string | null) =>
    api(`/academies/${academyId}/students/${m.id}/plan`, {
      method: "PATCH",
      json: { planId },
    }),
  );
  const record = useSave((input: object) => api(`/academies/${academyId}/payments`, { json: input }));
  const removePayment = useSave((id: string) => api(`/academies/${academyId}/payments/${id}`, { method: "DELETE" }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amountCents = toCents(amount);
    if (amountCents === null) return setProblem(t.fees.invalidAmount);
    const { input, problem } = check(
      paymentInput,
      {
        studentId: m.id,
        amountCents,
        method,
        paidOn,
        coversFrom,
        months,
        note,
      },
      t,
    );
    setProblem(problem);
    if (input)
      record.mutate(input, {
        onSuccess: () => {
          // Ready for the next one: the month after the ones just paid.
          setCoversFrom(addMonths(coversFrom, months));
          setNote("");
        },
      });
  };
  const error = problem ?? (record.error || setPlan.error || removePayment.error ? errorText(record.error ?? setPlan.error ?? removePayment.error) : null);

  return (
    <div className="fold-body">
      <Field label={t.fees.plan}>
        <select className="input" value={m.planId ?? ""} disabled={setPlan.isPending} onChange={(e) => setPlan.mutate(e.target.value || null)}>
          <option value="">{t.billingStatus.no_plan}</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {planLabel(p, t.billingStatus.exempt)}
            </option>
          ))}
        </select>
      </Field>
      <Membership academyId={academyId} m={m} all={all} />

      <form className="form" onSubmit={submit}>
        <h3>{t.fees.record}</h3>
        <div className="cols-2">
          <Field label={t.fees.amount}>
            <input
              className="input"
              inputMode="decimal"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                setProblem(null);
              }}
            />
          </Field>
          <Field label={t.fees.paidOn}>
            <input className="input" type="date" required max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </Field>
        </div>
        <div className="cols-2">
          <Field label={t.fees.covers}>
            <input className="input" type="month" required placeholder="2026-01" value={coversFrom} onChange={(e) => setCoversFrom(e.target.value)} />
          </Field>
          <Stepper label={t.fees.months} value={months} min={1} max={12} onChange={setMonths} />
        </div>
        <Chips
          label={t.fees.method}
          value={method}
          options={PAYMENT_METHODS.map((value) => ({
            value,
            label: t.paymentMethod[value],
          }))}
          onChange={setMethod}
        />
        <Field label={t.fees.note}>
          <input className="input" placeholder={t.fees.optional} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : record.isSuccess ? (
          <p className="muted" role="status">
            {t.fees.recorded}
          </p>
        ) : null}
        <Button type="submit" busy={record.isPending}>
          {t.fees.record}
        </Button>
      </form>

      <h3>{t.fees.history}</h3>
      <Loaded query={payments}>
        {(list) =>
          list.length ? (
            <ul className="notes">
              {list.map((p) => (
                <li key={p.id} className="note">
                  <strong>
                    {money(p.amountCents)} · {monthYear(p.coversFrom)}
                    {p.months > 1 ? ` (${t.academyCards.months(p.months)})` : ""}
                  </strong>
                  <footer>
                    <span>{[dayLong(p.paidOn), t.paymentMethod[p.method], p.note].filter(Boolean).join(" · ")}</span>
                    <button type="button" className="link" onClick={() => setRemoving(p.id)}>
                      {t.fees.deletePayment}
                    </button>
                  </footer>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t.fees.noPayments}</p>
          )
        }
      </Loaded>
      <Confirm
        open={!!removing}
        title={t.fees.deletePaymentTitle}
        text={t.fees.deletePaymentText}
        confirmLabel={t.fees.deletePayment}
        busy={removePayment.isPending}
        onConfirm={() => removing && removePayment.mutate(removing, { onSettled: () => setRemoving(null) })}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function StudentFee({ academyId, academyName, m, plans, all }: { academyId: string; academyName: string; m: BillingStudent; plans: Plan[]; all: BillingStudent[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const payer = all.find((x) => x.id === m.payerId);
  return (
    <li>
      <details className="fold" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="row row-person">
          <Avatar name={m.name} url={null} />
          <span className="row-body">
            <span className="row-title">{m.name}</span>
            <span className="row-meta">
              {[m.plan?.name ?? t.billingStatus.no_plan, m.paidThrough ? t.academyCards.paidThrough(monthYear(m.paidThrough)) : null, payer ? t.fees.paidBy(payer.name) : null].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="row-actions">
            <StatusBadge status={m.status} />
            <FeeReminder academy={academyName} m={m} family={all.filter((x) => x.payerId === m.id)} />
          </span>
        </summary>
        {/* Mounted only while open: its history is read then, and its form starts from today's numbers. */}
        {open ? <Panel academyId={academyId} m={m} plans={plans} all={all} /> : null}
      </details>
    </li>
  );
}

function Plans({ academyId, billing }: { academyId: string; billing: Billing }) {
  const t = useT();
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [period, setPeriod] = useState(1);
  const [dueDay, setDueDay] = useState(billing.billingDueDay);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Plan | null>(null);
  const add = useSave((input: object) => api(`/academies/${academyId}/plans`, { json: input }));
  const remove = useSave((id: string) => api(`/academies/${academyId}/plans/${id}`, { method: "DELETE" }));
  const saveDueDay = useSave(() =>
    api(`/academies/${academyId}/billing/settings`, {
      method: "PATCH",
      json: { billingDueDay: dueDay },
    }),
  );
  const saveNotice = useSave((kioskFeeNotice: boolean) => api(`/academies/${academyId}/billing/settings`, { method: "PATCH", json: { kioskFeeNotice } }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const priceCents = toCents(price);
    if (priceCents === null) return setProblem(t.fees.invalidAmount);
    const { input, problem } = check(planInput, { name, priceCents, periodMonths: period }, t);
    setProblem(problem);
    if (input)
      add.mutate(input, {
        onSuccess: () => {
          setName("");
          setPrice("");
        },
      });
  };

  return (
    <section className="card" aria-labelledby="plans-title">
      <h2 id="plans-title">{t.fees.plans}</h2>
      {billing.plans.length ? (
        <ul className="notes">
          {billing.plans.map((p) => (
            <li key={p.id} className="note">
              <strong>{planLabel(p, t.billingStatus.exempt)}</strong>
              <footer>
                <span>{t.fees.period(p.periodMonths)}</span>
                <button type="button" className="link" onClick={() => setRemoving(p)}>
                  {t.common.remove}
                </button>
              </footer>
            </li>
          ))}
        </ul>
      ) : null}
      <form className="form" onSubmit={submit}>
        <h3>{t.fees.newPlan}</h3>
        <Field label={t.admin.field.name}>
          <input className="input" placeholder={t.fees.newPlanPlaceholder} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="cols-2">
          <Field label={t.fees.amount} hint={t.fees.zeroExempt}>
            <input
              className="input"
              inputMode="decimal"
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                setProblem(null);
              }}
            />
          </Field>
          <Stepper label={t.fees.periodMonths} value={period} min={1} max={12} onChange={setPeriod} />
        </div>
        {problem || add.error || remove.error ? (
          <p className="form-error" role="alert">
            {problem ?? errorText(add.error ?? remove.error)}
          </p>
        ) : null}
        <Button type="submit" kind="ghost" busy={add.isPending}>
          {t.fees.addPlan}
        </Button>
      </form>
      <Stepper label={t.fees.dueDay} value={dueDay} min={1} max={28} onChange={setDueDay} />
      {dueDay !== billing.billingDueDay ? (
        <Button kind="ghost" busy={saveDueDay.isPending} onClick={() => saveDueDay.mutate()}>
          {t.fees.saveDueDay}
        </Button>
      ) : null}
      {/* Off unless the owner turns it on: it tells a student, at a shared tablet, about their own fees. */}
      <label className="toggle">
        <span>
          {t.fees.kioskNotice}
          <small className="muted" style={{ display: "block" }}>
            {t.fees.kioskNoticeHint}
          </small>
        </span>
        <input type="checkbox" checked={billing.kioskFeeNotice} disabled={saveNotice.isPending} onChange={(e) => saveNotice.mutate(e.target.checked)} />
      </label>
      {saveNotice.error ? (
        <p className="form-error" role="alert">
          {errorText(saveNotice.error)}
        </p>
      ) : null}
      <Confirm
        open={!!removing}
        title={removing ? t.fees.removePlanTitle(removing.name) : ""}
        text={t.fees.removePlanText}
        confirmLabel={t.common.remove}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id, { onSettled: () => setRemoving(null) })}
        onClose={() => setRemoving(null)}
      />
    </section>
  );
}

type Filter = "all" | "attention" | "paid" | "exempt" | "no_plan" | "frozen";

function Fees({ academyId, academyName }: { academyId: string; academyName: string }) {
  const t = useT();
  const billing = useBilling(academyId);
  const [filter, setFilter] = useState<Filter>("all");
  return (
    <Loaded query={billing}>
      {(b) => {
        const matches = (m: BillingStudent, f: Filter) => f === "all" || (f === "attention" ? m.status === "due" || m.status === "late" : m.status === f);
        const count = (f: Filter) => b.students.filter((m) => matches(m, f)).length;
        const shown = b.students.filter((m) => matches(m, filter));
        return (
          <div className="stack">
            {/* The filters take the whole line; the list and the plans start level below them. */}
            <Chips
              label={t.academy.fees}
              hideLabel
              value={filter}
              options={[
                { value: "all", label: t.fees.filterAll(b.students.length) },
                {
                  value: "attention",
                  label: `${t.fees.needsAttention} (${count("attention")})`,
                },
                {
                  value: "paid",
                  label: `${t.billingStatus.paid} (${count("paid")})`,
                },
                {
                  value: "exempt",
                  label: `${t.fees.exemptPlural} (${count("exempt")})`,
                },
                {
                  value: "no_plan",
                  label: `${t.billingStatus.no_plan} (${count("no_plan")})`,
                },
                // Only while someone is on hold: most academies never see it.
                ...(count("frozen") ? [{ value: "frozen" as const, label: `${t.fees.frozenPlural} (${count("frozen")})` }] : []),
              ]}
              onChange={setFilter}
            />
            <div className="split">
              {shown.length ? (
                <ul className="rows">
                  {shown.map((m) => (
                    <StudentFee key={m.id} academyId={academyId} academyName={academyName} m={m} plans={b.plans} all={b.students} />
                  ))}
                </ul>
              ) : (
                <p className="muted">{t.fees.nobody}</p>
              )}
              <Plans academyId={academyId} billing={b} />
            </div>
          </div>
        );
      }}
    </Loaded>
  );
}

export default function AcademyFees() {
  const t = useT();
  const { id = "" } = useParams();
  const academy = useAcademy(id);
  return (
    <Loaded query={academy}>
      {(a) => (
        <Page
          wide
          title={t.academy.fees}
          back={`/academia/${a.slug}`}
          action={
            <a className="icon-btn" href={`/api/academies/${a.id}/payments.csv`} download aria-label={t.fees.csv} title={t.fees.csv}>
              <Download aria-hidden />
            </a>
          }
        >
          <p className="muted">{t.fees.intro}</p>
          <Fees academyId={a.id} academyName={a.name} />
        </Page>
      )}
    </Loaded>
  );
}
