// An academy's first screen. For the people who run it, it is the start of the day: what they register
// most one tap away, the roll calls still to take, today's classes, who is ready for the next stripe or
// belt, the month's fees (for the owner) and what is coming up (what the
// academy is and how it is going is its own tab, academy-about.tsx). A student of the academy (the e-mail
// of their login is on a record) sees their own record, the week's classes and what is coming up. Anyone
// else sees what the academy is and can ask to join its staff.
import { Bell, CalendarPlus, ChevronRight, ClockPlus, HandCoins, Search, Settings, UserPlus } from "lucide-react";
import { Link, useParams } from "react-router";

import { isOwner, isStaff, useAcademy, useBilling, useClasses, useOwnRecords, usePendingRollCalls, useStudents, useTrials, type Academy } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { dayLong, isoWeekday, money, moneyRound } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useMe, useSave, type Me } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { monthlyCents, readyToGraduate } from "@/shared/domain";
import { AcademySwitch, ClassRow, FeeReminder, Location, UpcomingEvents, WeekClasses } from "@/ui/academy-cards";
import { Avatar, BeltBar, Button, Loaded, Page, PersonRow } from "@/ui/kit";

/** What gets registered most often, one tap away. */
function QuickActions({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const actions = [
    { to: `${base}/alunos/novo`, icon: UserPlus, label: t.students.add },
    { to: `${base}/horarios?nova`, icon: ClockPlus, label: t.scheduleEdit.newClass },
    { to: `${base}/eventos/novo`, icon: CalendarPlus, label: t.academyCards.newEvent },
    // Fees are the owner's alone.
    ...(isOwner(a) ? [{ to: `${base}/mensalidades`, icon: HandCoins, label: t.fees.record }] : []),
  ];
  return (
    <nav className="quick" aria-label={t.academy.quickActions}>
      {actions.map(({ to, icon: Icon, label }) => (
        <Link key={to} to={to}>
          <Icon aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Classes of the last days that already happened and have no roll call. Shown only when there are any. */
function RollCallsToDo({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const calls = usePendingRollCalls(a.id).data;
  if (!calls?.length) return null;
  return (
    <section className="card" aria-labelledby="todo-title">
      <div className="between">
        <h2 id="todo-title">{t.academy.pendingRollCalls}</h2>
        <small className="badge badge-alert">{calls.length}</small>
      </div>
      <ul className="rows">
        {calls.map((c) => (
          <ClassRow key={c.class.id + c.date} c={c.class} to={`${base}/chamada/${c.class.id}/${c.date}`} note={dayLong(c.date)} />
        ))}
      </ul>
    </section>
  );
}

/** Visitors who asked for a trial class and still wait for a confirmation. Shown only when there are any. */
function TrialsToConfirm({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const waiting = useTrials(a.id).data?.filter((r) => r.status === "pending");
  if (!waiting?.length) return null;
  return (
    <section className="card" aria-labelledby="trials-title">
      <div className="between">
        <h2 id="trials-title">{t.trials.pendingCard}</h2>
        <small className="badge badge-alert">{waiting.length}</small>
      </div>
      <ul className="rows">
        {waiting.slice(0, 3).map((r) => (
          <li key={r.id}>
            <Link to={`${base}/experimentais`} className="row row-plain">
              <span className="row-body">
                <span className="row-title">{r.name}</span>
                <span className="row-meta">
                  {r.title} · {t.trials.when(dayLong(r.date), r.startTime)}
                </span>
              </span>
              <small className="badge">{t.trials.status.pending}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Students with the classes their belt asks for before the next stripe or belt. Shown only when there are any. */
function ReadyToGraduate({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const ready = useStudents(a.id).data?.filter((s) => s.active && readyToGraduate({ classes: s.rankClasses, needed: s.rankNeeded }));
  if (!ready?.length) return null;
  return (
    <section className="card" aria-labelledby="ready-title">
      <div className="between">
        <h2 id="ready-title">{t.graduation.readyCard}</h2>
        <Link to={`${base}/graduacao`} className="link">
          {t.academy.seeAll}
        </Link>
      </div>
      <ul className="rows">
        {ready.slice(0, 4).map((s) => (
          <li key={s.id}>
            <Link to={`${base}/alunos/${s.id}`} className="row row-person">
              <Avatar name={s.name} url={null} />
              <span className="row-body">
                <span className="row-title">{s.name}</span>
                <span className="row-meta">{t.graduation.progress(s.rankClasses, s.rankNeeded)}</span>
                <BeltBar belt={s.belt} stripes={s.stripes} />
              </span>
              <small className="badge badge-ok">{t.graduation.graduate}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The month's fees at a glance, for the owner alone: what came in, what is still to come, what is late and who owes it. */
function MonthFees({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const billing = useBilling(a.id).data;
  if (!billing) return null;
  const late = billing.students.filter((m) => m.status === "late");
  return (
    <section className="card" aria-labelledby="month-fees-title">
      <div className="between">
        <h2 id="month-fees-title">{t.fees.month}</h2>
        <Link to={`${base}/mensalidades`} className="link">
          {t.academy.seeAll}
        </Link>
      </div>
      <div className="tiles tiles-wide">
        {(
          [
            [billing.month.receivedCents, t.fees.received],
            [billing.month.dueCents, t.fees.toCome],
            [billing.month.lateCents, t.fees.late],
          ] as const
        ).map(([cents, label]) => (
          <div key={label} className="tile">
            <span className="num">{moneyRound(cents)}</span>
            <span className="eyebrow">{label}</span>
          </div>
        ))}
      </div>
      {late.length ? (
        <ul className="rows">
          {late.slice(0, 4).map((m) => {
            // In a family the reminder goes to whoever pays, with everything the family has in open.
            const payer = billing.students.find((x) => x.id === m.payerId);
            const asked = payer ?? m;
            return (
              <PersonRow
                key={m.id}
                person={{ name: m.name }}
                meta={[t.finance.lateMonths(m.lateMonths), money(m.lateMonths * monthlyCents(m.plan)), payer ? t.fees.paidBy(payer.name) : null].filter(Boolean).join(" · ")}
              >
                <FeeReminder academy={a.name} m={asked} family={billing.students.filter((x) => x.payerId === asked.id)} />
              </PersonRow>
            );
          })}
        </ul>
      ) : (
        <p className="muted">{t.fees.nobodyLate}</p>
      )}
    </section>
  );
}

function Today({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const classes = useClasses(a.id);
  const today = useToday();
  return (
    <section className="card" aria-labelledby="today-title">
      <div className="between">
        <h2 id="today-title">{t.academy.today}</h2>
        <Link to={`${base}/horarios`} className="link">
          {t.academy.schedule}
        </Link>
      </div>
      <Loaded query={classes}>
        {(list) => {
          const todays = list.filter((c) => c.weekday === isoWeekday(new Date(`${today}T12:00:00`)));
          if (!list.length) return <p className="muted">{t.academy.noSchedule}</p>;
          return todays.length ? (
            <ul className="rows">
              {todays.map((c) => (
                <ClassRow key={c.id} c={c} to={`${base}/chamada/${c.id}/${today}`} />
              ))}
            </ul>
          ) : (
            <p className="muted">{t.calendar.nothing}</p>
          );
        }}
      </Loaded>
    </section>
  );
}

/** The person's own records in this academy: theirs, or their children's. Each opens the student's page, to read. */
function OwnRecords({ records, base }: { records: Me["students"]; base: string }) {
  const t = useT();
  return (
    <section className="card" aria-labelledby="own-title">
      <h2 id="own-title">{t.academy.ownRecords(records.length)}</h2>
      <ul className="rows">
        {records.map((r) => (
          <li key={r.id}>
            <Link to={`${base}/alunos/${r.id}`} className="row row-person">
              <Avatar name={r.name} url={null} />
              <span className="row-body">
                <span className="row-title">{r.name}</span>
                <span className="row-meta">
                  {t.belt[r.belt]} · {t.students.stripes(r.stripes)}
                </span>
                <BeltBar belt={r.belt} stripes={r.stripes} />
              </span>
              <ChevronRight aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function View({ a }: { a: Academy }) {
  const t = useT();
  const me = useMe().data;
  const base = `/academia/${a.slug}`;
  const staff = isStaff(a);
  const own = useOwnRecords().filter((r) => r.academy.id === a.id);
  // Someone on the staff who also trains here reads their record with everyone else's, in the students' list.
  const student = !staff && own.length > 0;
  const join = useSave(() => api(`/academies/${a.id}/join`, { method: "POST" }));
  const leave = useSave(() => api(`/academies/${a.id}/staff/${me?.user.id}`, { method: "DELETE" }));
  const unread = me?.unreadNotifications ?? 0;

  return (
    <Page
      wide={staff || student}
      title={staff ? t.nav.home : a.name}
      back={a.membership || student ? undefined : "/academia/buscar"}
      action={
        a.membership ? (
          <span className="head-actions">
            <Link to="/academia/buscar" className="icon-btn" aria-label={t.academy.searchAcademies}>
              <Search aria-hidden />
            </Link>
            <Link to="/notificacoes" className="icon-btn bell" aria-label={unread ? `${t.nav.notifications} (${unread})` : t.nav.notifications}>
              <Bell aria-hidden />
              {unread ? <b aria-hidden>{unread}</b> : null}
            </Link>
            <Link to="/ajustes" className="icon-btn only-narrow" aria-label={t.nav.settings}>
              <Settings aria-hidden />
            </Link>
          </span>
        ) : null
      }
    >
      <p className="muted">{(staff ? [a.name, a.membership && t.academy.role[a.membership.role]] : [a.affiliation, a.city]).filter(Boolean).join(" · ")}</p>

      {a.status === "pending" ? (
        <div className="notice" role="status">
          <strong>{t.academy.underReview}</strong>
          <p className="muted">{t.academy.underReviewText}</p>
          {a.registration ? (
            <Link to={`${base}/cadastro`} className="link">
              {t.academy.fixData}
            </Link>
          ) : null}
        </div>
      ) : null}
      {a.status === "rejected" ? (
        <div className="notice" role="status">
          <strong>{t.academy.rejected}</strong>
          {a.registration?.reviewNote ? <p className="pre">{a.registration.reviewNote}</p> : null}
          <p className="muted">{t.academy.rejectedText}</p>
          {a.registration ? (
            <Link to={`${base}/cadastro`} className="btn btn-primary">
              {t.academy.fixResubmit}
            </Link>
          ) : null}
        </div>
      ) : null}

      {a.status === "approved" && !a.membership && !student ? (
        <>
          <p>{t.academy.visitorText}</p>
          <Button block busy={join.isPending} onClick={() => join.mutate()}>
            {t.academy.askToJoin}
          </Button>
        </>
      ) : null}
      {a.membership?.status === "pending" ? (
        <div className="notice" role="status">
          <strong>{t.academy.requestSent}</strong>
          <p className="muted">{t.academy.notMemberYet}</p>
          <Button kind="ghost" small busy={leave.isPending} onClick={() => leave.mutate()}>
            {t.academy.cancelRequest}
          </Button>
        </div>
      ) : null}
      {join.error || leave.error ? (
        <p className="form-error" role="alert">
          {errorText(join.error ?? leave.error)}
        </p>
      ) : null}

      {staff ? (
        <>
          <AcademySwitch current={a.slug} to={(slug) => `/academia/${slug}`} />
          <QuickActions a={a} base={base} />
          <div className="split split-upright">
            <div className="stack">
              <TrialsToConfirm a={a} base={base} />
              <RollCallsToDo a={a} base={base} />
              <Today a={a} base={base} />
            </div>
            <div className="stack">
              {/* Fees are the owner's alone. */}
              {isOwner(a) ? <MonthFees a={a} base={base} /> : null}
              <ReadyToGraduate a={a} base={base} />
              <UpcomingEvents academyId={a.id} base={base} />
            </div>
          </div>
        </>
      ) : student ? (
        <div className="split split-upright">
          <div className="stack">
            <OwnRecords records={own} base={base} />
            <WeekClasses academyId={a.id} />
          </div>
          <div className="stack">
            <UpcomingEvents academyId={a.id} />
            <Location a={a} />
          </div>
        </div>
      ) : (
        <Location a={a} />
      )}
    </Page>
  );
}

export default function AcademyPage() {
  const { id = "" } = useParams();
  const academy = useAcademy(id);
  return <Loaded query={academy}>{(a) => <View a={a} />}</Loaded>;
}
