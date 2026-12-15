// The academy's money, for its owner: what came in and went out each month, what was left, how the
// number of students moves and who is late; and the expenses, which are recorded here. Everything on the
// page follows the month picked on the charts. Records only: the app moves no money.
import { ChevronLeft, ChevronRight, Pencil, Plus, TrendingDown, TrendingUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";

import { isOwner, useAcademy, useFinance, type Academy, type Expense, type Finance, type FinanceMonth } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { dayLong, money, moneyRound, monthName, monthYear, toCents } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { EXPENSE_CATEGORIES, expenseCountsIn, expenseInput, type ExpenseCategory } from "@/shared/domain";
import { Columns, Legend } from "@/ui/charts";
import { Button, Confirm, Field, Loaded, Page } from "@/ui/kit";

const profit = (m: FinanceMonth) => m.revenueCents - m.expenseCents;

/** How a number moved since the month before: the words and whether it went up; nothing when it stood still. */
function moved(now: number, before: number, show: (diff: number) => string) {
  const diff = now - before;
  return diff ? { text: `${diff > 0 ? "+" : "−"}${show(Math.abs(diff))}`, up: diff > 0 } : null;
}
/** The same for money that is never negative: as a share of what it was, where there was something. */
const movedShare = (now: number, before: number) => moved(now, before, (diff) => (before > 0 ? `${Math.round((diff / before) * 100)}%` : moneyRound(diff)));

/** A headline number of the month, how it moved since the month before (`versus` names it) and a note. */
function Stat({ label, value, move, upIsGood = true, versus, note }: { label: string; value: string; move: ReturnType<typeof moved>; upIsGood?: boolean; versus?: string; note?: string }) {
  const Icon = move?.up ? TrendingUp : TrendingDown;
  return (
    <div className="tile">
      <span className="num">{value}</span>
      <span className="eyebrow">{label}</span>
      <span className="tile-note">
        {move ? (
          <span>
            <b className={move.up === upIsGood ? "is-good" : "is-bad"}>
              <Icon aria-hidden /> {move.text}
            </b>{" "}
            {versus}
          </span>
        ) : null}
        {note ? <span>{note}</span> : null}
      </span>
    </div>
  );
}

/** Amounts under names, largest first, as bars on one scale. */
function Ranked({ rows }: { rows: { name: string; cents: number }[] }) {
  const top = Math.max(1, ...rows.map((r) => r.cents));
  return (
    <ol className="ranking">
      {rows.map((r) => (
        <li key={r.name}>
          <span>{r.name}</span>
          <b>{money(r.cents)}</b>
          <i style={{ width: `${(r.cents / top) * 100}%` }} />
        </li>
      ))}
    </ol>
  );
}

function ExpenseForm({ academyId, editing, month, onDone }: { academyId: string; editing: Expense | null; month: string; onDone: () => void }) {
  const t = useT();
  const today = useToday();
  const [description, setDescription] = useState(editing?.description ?? "");
  const [category, setCategory] = useState<ExpenseCategory>(editing?.category ?? "rent");
  const [amount, setAmount] = useState(editing ? String(editing.amountCents / 100) : "");
  // A new expense goes in the month on screen: today when that is this month, otherwise its first day.
  const [spentOn, setSpentOn] = useState(editing?.spentOn ?? (month === today.slice(0, 7) ? today : `${month}-01`));
  const [monthly, setMonthly] = useState(editing?.monthly ?? false);
  const [endsOn, setEndsOn] = useState(editing?.endsOn ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const path = `/academies/${academyId}/expenses${editing ? `/${editing.id}` : ""}`;
  const save = useSave((input: object) => api(path, { method: editing ? "PUT" : "POST", json: input }));
  const remove = useSave(() => api(path, { method: "DELETE" }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const amountCents = toCents(amount);
    if (amountCents === null) return setProblem(t.fees.invalidAmount);
    const { input, problem } = check(expenseInput, { description, category, amountCents, spentOn, monthly, endsOn }, t);
    setProblem(problem);
    if (input) save.mutate(input, { onSuccess: onDone });
  };
  return (
    <form className="card form" onSubmit={submit}>
      <h2>{editing ? t.finance.editExpense : t.finance.newExpense}</h2>
      <Field label={t.finance.description}>
        {/* Focused on opening, which also brings the form into view from wherever it was asked for. */}
        <input className="input" autoFocus maxLength={80} placeholder={t.finance.descriptionPlaceholder} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="cols-2">
        <Field label={t.fees.amount}>
          <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label={t.finance.spentOn}>
          <input className="input" type="date" required value={spentOn} onChange={(e) => setSpentOn(e.target.value)} />
        </Field>
      </div>
      <Field label={t.finance.category}>
        <select className="input" value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)}>
          {EXPENSE_CATEGORIES.map((value) => (
            <option key={value} value={value}>
              {t.expenseCategory[value]}
            </option>
          ))}
        </select>
      </Field>
      <label className="toggle">
        <span>
          {t.finance.monthly}
          <small className="muted" style={{ display: "block" }}>
            {t.finance.monthlyHint}
          </small>
        </span>
        <input type="checkbox" checked={monthly} onChange={(e) => setMonthly(e.target.checked)} />
      </label>
      {monthly ? (
        <Field label={t.finance.endsOn} hint={t.finance.endsOnHint}>
          <input className="input" type="month" placeholder="2026-12" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </Field>
      ) : null}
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
          {editing ? t.common.save : t.finance.addExpense}
        </Button>
      </div>
      {editing ? (
        <Button kind="quiet" onClick={() => setRemoving(true)}>
          {t.finance.removeExpense}
        </Button>
      ) : null}
      <Confirm
        open={removing}
        title={t.finance.removeExpenseTitle(description)}
        text={t.finance.removeExpenseText}
        confirmLabel={t.common.remove}
        busy={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSuccess: onDone })}
        onClose={() => setRemoving(false)}
      />
    </form>
  );
}

type Editing = Expense | "new" | null;

function Overview({ a, data, editing, setEditing }: { a: Academy; data: Finance; editing: Editing; setEditing: (editing: Editing) => void }) {
  const t = useT();
  const last = data.months.length - 1;
  const [picked, setPicked] = useState(last);
  const m = data.months[picked];
  const before = picked > 0 ? data.months[picked - 1] : null;
  const versus = before ? t.finance.versus(monthName(before.month)) : undefined;
  const labels = data.months.map((x) => monthName(x.month, "short"));
  const spent = data.expenses.filter((e) => expenseCountsIn(e, m.month));
  const margin = m.revenueCents ? Math.round((profit(m) / m.revenueCents) * 100) : null;
  const lost = profit(m) < 0;
  // What one paying student brings in a month, by the plans as they are today.
  const perStudent = data.expected.paying ? data.expected.monthlyCents / data.expected.paying : 0;
  const facts = [
    { label: t.finance.averageTicket, hint: t.finance.averageTicketHint, value: m.payers ? money(Math.round(m.revenueCents / m.payers)) : "–" },
    { label: t.finance.expected, hint: t.finance.expectedHint(data.expected.paying), value: money(data.expected.monthlyCents) },
    { label: t.finance.breakEven, hint: t.finance.breakEvenHint(data.expected.paying), value: perStudent ? t.finance.students(Math.ceil(m.expenseCents / perStudent)) : "–" },
    { label: t.finance.costPerStudent, hint: t.finance.costPerStudentHint, value: m.students ? money(Math.round(m.expenseCents / m.students)) : "–" },
    { label: t.finance.perClass, hint: t.finance.perClassHint(m.classes), value: m.classes ? String(Math.round(m.presences / m.classes)) : "–" },
    { label: t.finance.churn, hint: t.finance.churnHint, value: before?.students ? `${Math.round((m.left / before.students) * 100)}%` : "–" },
  ];
  const describe = (text: (x: FinanceMonth) => string) => (i: number) => `${monthYear(data.months[i].month)}: ${text(data.months[i])}`;

  return (
    <>
      <div className="between">
        <h2>{monthYear(m.month)}</h2>
        <span className="head-actions">
          <button type="button" className="icon-btn" aria-label={t.finance.previousMonth} disabled={picked === 0} onClick={() => setPicked(picked - 1)}>
            <ChevronLeft aria-hidden />
          </button>
          <button type="button" className="icon-btn" aria-label={t.finance.nextMonth} disabled={picked === last} onClick={() => setPicked(picked + 1)}>
            <ChevronRight aria-hidden />
          </button>
        </span>
      </div>
      <div className="tiles tiles-wide">
        <Stat label={t.finance.revenue} value={moneyRound(m.revenueCents)} move={before && movedShare(m.revenueCents, before.revenueCents)} versus={versus} />
        <Stat label={t.finance.expenses} value={moneyRound(m.expenseCents)} move={before && movedShare(m.expenseCents, before.expenseCents)} upIsGood={false} versus={versus} />
        <Stat
          label={lost ? t.finance.loss : t.finance.profit}
          value={moneyRound(profit(m))}
          move={before && moved(profit(m), profit(before), moneyRound)}
          versus={versus}
          note={margin === null ? undefined : t.finance.margin(margin)}
        />
        <Stat label={t.finance.activeStudents} value={String(m.students)} move={before && moved(m.students, before.students, String)} versus={versus} note={t.finance.joinedLeft(m.joined, m.left)} />
      </div>

      <div className="split split-upright">
        <div className="stack">
          <section className="card" aria-labelledby="flow-title">
            <h2 id="flow-title">{t.finance.revenueAndExpenses}</h2>
            <Legend
              items={[
                { name: t.finance.revenue, tone: "in", value: money(m.revenueCents) },
                { name: t.finance.expenses, tone: "out", value: money(m.expenseCents) },
              ]}
            />
            <Columns
              label={t.finance.revenueAndExpenses}
              labels={labels}
              series={[
                { tone: "in", values: data.months.map((x) => x.revenueCents) },
                { tone: "out", values: data.months.map((x) => x.expenseCents) },
              ]}
              selected={picked}
              onSelect={setPicked}
              format={(cents) => moneyRound(cents, true)}
              describe={describe((x) => `${t.finance.revenue} ${money(x.revenueCents)}, ${t.finance.expenses} ${money(x.expenseCents)}`)}
            />
            <p className="muted">{t.finance.last12}</p>
          </section>

          <section className="card" aria-labelledby="result-title">
            <h2 id="result-title">{t.finance.result}</h2>
            <Legend items={[{ name: lost ? t.finance.loss : t.finance.profit, tone: lost ? "out" : "result", value: money(profit(m)) }]} />
            <Columns
              label={t.finance.result}
              labels={labels}
              series={[{ tone: "result", values: data.months.map(profit) }]}
              selected={picked}
              onSelect={setPicked}
              format={(cents) => moneyRound(cents, true)}
              describe={describe((x) => `${profit(x) < 0 ? t.finance.loss : t.finance.profit} ${money(profit(x))}`)}
            />
          </section>

          <section className="card" aria-labelledby="growth-title">
            <h2 id="growth-title">{t.finance.activeStudents}</h2>
            <Legend items={[{ name: t.nav.students, tone: "plain", value: String(m.students) }]} />
            <Columns
              label={t.finance.activeStudents}
              labels={labels}
              series={[{ tone: "plain", values: data.months.map((x) => x.students) }]}
              selected={picked}
              onSelect={setPicked}
              format={String}
              describe={describe((x) => `${t.finance.students(x.students)}, ${t.finance.joinedLeft(x.joined, x.left)}`)}
            />
          </section>

          <section className="card" aria-labelledby="trials-title">
            <div className="between">
              <h2 id="trials-title">{t.trials.financeTitle}</h2>
              <Link to={`/academia/${a.slug}/experimentais`} className="link">
                {t.trials.nav}
              </Link>
            </div>
            {data.trials.asked ? (
              <>
                <div className="tiles">
                  {[
                    [t.trials.asked, data.trials.asked],
                    [t.trials.cameCount, data.trials.came],
                    [t.trials.joinedCount, data.trials.joined],
                  ].map(([label, n]) => (
                    <div className="tile" key={label}>
                      <span className="num">{n}</span>
                      <span className="eyebrow">{label}</span>
                    </div>
                  ))}
                </div>
                <small className="muted">{t.trials.financeText(data.trials.days)}</small>
              </>
            ) : (
              <p className="muted">{t.trials.financeNone(data.trials.days)}</p>
            )}
          </section>
        </div>

        <div className="stack">
          {editing ? <ExpenseForm key={editing === "new" ? "new" : editing.id} academyId={a.id} editing={editing === "new" ? null : editing} month={m.month} onDone={() => setEditing(null)} /> : null}

          <section className="card" aria-labelledby="spent-title">
            <h2 id="spent-title">{t.finance.expensesOf(monthName(m.month))}</h2>
            {spent.length ? (
              <>
                <Ranked rows={m.byCategory.map((c) => ({ name: t.expenseCategory[c.name], cents: c.cents }))} />
                <ul className="rows">
                  {spent.map((e) => (
                    <li key={e.id} className="row row-plain">
                      <span className="row-body">
                        <span className="row-title">{e.description}</span>
                        <span className="row-meta">{[money(e.amountCents), e.monthly ? t.finance.monthlyBadge : dayLong(e.spentOn)].join(" · ")}</span>
                      </span>
                      <button type="button" className="icon-btn" aria-label={`${t.finance.editExpense}: ${e.description}`} onClick={() => setEditing(e)}>
                        <Pencil aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted">{t.finance.noExpenses}</p>
            )}
          </section>

          <section className="card" aria-labelledby="income-title">
            <h2 id="income-title">{t.finance.revenueOf(monthName(m.month))}</h2>
            {m.revenueCents ? (
              <>
                <h3>{t.finance.byPlan}</h3>
                <Ranked rows={m.byPlan.map((p) => ({ name: p.name ?? t.finance.noPlan, cents: p.cents }))} />
                <h3>{t.finance.byMethod}</h3>
                <Ranked rows={m.byMethod.map((p) => ({ name: t.paymentMethod[p.name], cents: p.cents }))} />
              </>
            ) : (
              <p className="muted">{t.finance.noRevenue}</p>
            )}
          </section>

          <section className="card" aria-labelledby="late-title">
            <div className="between">
              <h2 id="late-title">{t.finance.late}</h2>
              <Link to={`/academia/${a.slug}/mensalidades`} className="link">
                {t.academy.fees}
              </Link>
            </div>
            {data.late.students.length ? (
              <>
                <p>
                  <span className="num">{moneyRound(data.late.cents)}</span> <span className="muted">{t.finance.lateCount(data.late.students.length)}</span>
                </p>
                <ul className="rows">
                  {data.late.students.slice(0, 5).map((st) => (
                    <li key={st.id} className="row row-plain">
                      <span className="row-body">
                        <span className="row-title">{st.name}</span>
                        <span className="row-meta">{t.finance.lateMonths(st.lateMonths)}</span>
                      </span>
                      <b>{money(st.cents)}</b>
                    </li>
                  ))}
                </ul>
                {data.late.students.length > 5 ? <p className="muted">{t.finance.more(data.late.students.length - 5)}</p> : null}
              </>
            ) : (
              <p className="muted">{t.finance.nobodyLate}</p>
            )}
          </section>

          <section className="card" aria-labelledby="facts-title">
            <h2 id="facts-title">{t.finance.indicators}</h2>
            <ul className="rows">
              {facts.map((f) => (
                <li key={f.label} className="row row-plain">
                  <span className="row-body">
                    <span className="row-title">{f.label}</span>
                    <span className="row-meta">{f.hint}</span>
                  </span>
                  <b>{f.value}</b>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Every number the charts draw, for who reads numbers better than bars. */}
      <details className="more">
        <summary>{t.finance.table}</summary>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {[t.finance.month, t.finance.revenue, t.finance.expenses, t.finance.profit, t.nav.students, t.finance.joined, t.finance.left, t.finance.presences].map((head) => (
                  <th key={head} scope="col">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...data.months].reverse().map((x) => (
                <tr key={x.month}>
                  <th scope="row">{monthYear(x.month)}</th>
                  {[money(x.revenueCents), money(x.expenseCents), money(profit(x)), x.students, x.joined, x.left, x.presences].map((cell, i) => (
                    <td key={i}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function Screen({ a }: { a: Academy }) {
  const t = useT();
  const finance = useFinance(a.id);
  const [editing, setEditing] = useState<Editing>(null);
  const base = `/academia/${a.slug}`;
  return (
    <Page
      wide
      title={t.finance.title}
      back={base}
      action={
        isOwner(a) && !editing ? (
          <Button small icon={Plus} onClick={() => setEditing("new")}>
            {t.finance.newExpense}
          </Button>
        ) : null
      }
    >
      <p className="muted">
        {t.finance.intro}{" "}
        <Link to={`${base}/mensalidades`} className="link">
          {t.academy.fees}
        </Link>
      </p>
      <Loaded query={finance}>{(data) => <Overview a={a} data={data} editing={editing} setEditing={setEditing} />}</Loaded>
    </Page>
  );
}

export default function AcademyFinance() {
  const { id = "" } = useParams();
  const academy = useAcademy(id);
  return <Loaded query={academy}>{(a) => <Screen a={a} />}</Loaded>;
}
