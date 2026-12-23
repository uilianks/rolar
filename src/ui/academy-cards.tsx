// The cards on an academy's page, each with its own data: what is coming up, who came most, the
// medals. Also the rows the other academy screens reuse.
import { ChevronRight, MessageCircle } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";

import { useClasses, useEvents, useMedals, useMyAcademies, useRanking, type Academy, type AcademyClass, type AcademyEvent, type BillingStudent } from "@/lib/academy";
import { dateFmt, duration, listOf, money, monthName } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { BELT_STRIPES, owedCents, readyToGraduate, whatsappLink, type Belt, type BillingStatus, type RankProgress } from "@/shared/domain";

import { Chips, Loaded } from "./kit";

/** Which academy is on screen, for someone who runs more than one: each has its own pages. */
export function AcademySwitch({ current, to }: { current: string; to: (slug: string) => string }) {
  const t = useT();
  const navigate = useNavigate();
  const mine = useMyAcademies();
  if (mine.length < 2) return null;
  return <Chips label={t.nav.academy} hideLabel value={current} options={mine.map((m) => ({ value: m.academy.slug, label: m.academy.name }))} onChange={(slug) => void navigate(to(slug))} />;
}

/** Where the academy is, and its links. */
export function Location({ a }: { a: Pick<Academy, "name" | "address" | "city" | "website" | "instagram"> & { phone?: string | null } }) {
  const t = useT();
  const place = [a.address, a.city].filter(Boolean).join(", ");
  return (
    <section className="card" aria-labelledby="place-title">
      <h2 id="place-title">{t.academy.location}</h2>
      {place ? <p>{place}</p> : null}
      <p className="between" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
        {a.phone ? (
          <a className="link" href={`tel:${a.phone.replace(/[^+\d]/g, "")}`}>
            {a.phone}
          </a>
        ) : null}
        {place ? (
          <a className="link" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${a.name}, ${place}`)}`} target="_blank" rel="noreferrer">
            {t.academy.openMap}
          </a>
        ) : null}
        {a.website ? (
          <a className="link" href={a.website} target="_blank" rel="noreferrer">
            {t.newAcademy.website}
          </a>
        ) : null}
        {a.instagram ? (
          <a className="link" href={`https://instagram.com/${a.instagram}`} target="_blank" rel="noreferrer">
            @{a.instagram}
          </a>
        ) : null}
      </p>
    </section>
  );
}

/** One class of the timetable: a link when `to` is given (the roll call), otherwise just the line. */
export function ClassRow({ c, to, note, off, children }: { c: AcademyClass; to?: string; note?: string | null; off?: boolean; children?: ReactNode }) {
  const t = useT();
  const className = `row row-class${off ? " is-off" : ""}`;
  const body = (
    <>
      <b>{c.startTime}</b>
      <span className="row-body">
        <span className="row-title">{c.title}</span>
        <span className="row-meta">{[t.sessionKind[c.kind], duration(c.durationMin), note].filter(Boolean).join(" · ")}</span>
      </span>
      {children ?? (to ? <small className="badge">{t.academy.rollCall}</small> : <span />)}
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className={className}>
          {body}
        </Link>
      ) : (
        <div className={className}>{body}</div>
      )}
    </li>
  );
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

/**
 * The week's classes in short, a line per day. `base`: the academy's pages, for the staff, who change the
 * classes on the timetable's own page; the students just read them.
 */
export function WeekClasses({ academyId, base }: { academyId: string; base?: string }) {
  const t = useT();
  const classes = useClasses(academyId);
  return (
    <section className="card" aria-labelledby="week-title">
      <div className="between">
        <h2 id="week-title">{t.academy.schedule}</h2>
        {base ? (
          <Link to={`${base}/horarios`} className="link">
            {t.academy.seeAll}
          </Link>
        ) : null}
      </div>
      <Loaded query={classes}>
        {(list) =>
          list.length ? (
            <ul className="rows">
              {WEEKDAYS.filter((day) => list.some((c) => c.weekday === day)).map((day) => (
                <li key={day} className="row row-class">
                  <b>{t.weekdayShort[day]}</b>
                  <span className="row-body">
                    {list
                      .filter((c) => c.weekday === day)
                      .map((c) => (
                        <span key={c.id} className="row-title">
                          {c.startTime} · {c.title}
                        </span>
                      ))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{base ? t.academy.noSchedule : t.academy.noScheduleYet}</p>
          )
        }
      </Loaded>
    </section>
  );
}

/** One event: a link to its page when `base` is given (the staff's), otherwise just the line, with where it is. */
export function EventRow({ event: e, base }: { event: AcademyEvent; base?: string }) {
  const t = useT();
  const day = new Date(e.startsAt);
  const body = (
    <>
      <span className="row-date">
        <b>{day.getDate()}</b>
        <span>{dateFmt({ month: "short" }).format(day).replace(".", "")}</span>
      </span>
      <span className="row-body">
        <span className="row-title">{e.title}</span>
        <span className="row-meta">
          {(base ? [t.eventKind[e.kind], e.kind === "competition" ? t.academyCards.competing(e.going) : t.academyCards.going(e.going)] : [t.eventKind[e.kind], e.location]).filter(Boolean).join(" · ")}
        </span>
      </span>
    </>
  );
  return (
    <li>
      {base ? (
        <Link to={`${base}/eventos/${e.id}`} className="row">
          {body}
          <ChevronRight aria-hidden />
        </Link>
      ) : (
        <div className="row">{body}</div>
      )}
    </li>
  );
}

export function StatusBadge({ status }: { status: BillingStatus }) {
  const t = useT();
  return <small className={`badge${status === "late" ? " badge-alert" : status === "paid" || status === "exempt" ? " badge-ok" : ""}`}>{t.billingStatus[status]}</small>;
}

/** How far a student is from the next stripe or belt: classes since the last graduation, against what the belt asks for. Nothing for a belt with no rule. */
export function RankMeter({ belt, stripes, progress }: { belt: Belt; stripes: number; progress: RankProgress }) {
  const t = useT();
  if (!progress.needed) return null;
  return (
    <span className="meter">
      <span>
        <b>{t.graduation.progress(progress.classes, progress.needed)}</b> {belt !== "black" && stripes >= BELT_STRIPES ? t.graduation.forBelt : t.graduation.forStripe}
      </span>
      {readyToGraduate(progress) ? <small className="badge badge-ok">{t.graduation.readyBadge}</small> : null}
      <progress value={Math.min(progress.classes, progress.needed)} max={progress.needed} />
    </span>
  );
}

/** What settles a student's months in open. */
const owes = (m: BillingStudent) => (m.plan ? owedCents(m.plan, m.owed.length) : 0);

/**
 * For a student with months in open: opens WhatsApp with the reminder written (whose fee, which months,
 * how much). The app sends nothing: the owner reads it, changes it if they like and sends it themselves.
 * `family`: the students this one pays for; with any of them in open too, one reminder asks for the total.
 * A student someone else pays for has no reminder of their own: it goes to whoever pays.
 */
export function FeeReminder({ academy, m, family = [] }: { academy: string; m: BillingStudent; family?: BillingStudent[] }) {
  const t = useT();
  const open = [m, ...family].filter((x) => owes(x) > 0);
  if (m.payerId || !open.length) return null;
  const [first, last] = [m.owed[0], m.owed[m.owed.length - 1]];
  const text =
    open.length === 1 && open[0] === m
      ? t.fees.reminder({
          academy,
          name: m.name.split(" ")[0],
          months: first === last ? monthName(first) : t.fees.monthsRange(monthName(first), monthName(last)),
          amount: money(owes(m)),
        })
      : t.fees.familyReminder({ academy, names: listOf(open.map((x) => x.name.split(" ")[0])), amount: money(open.reduce((sum, x) => sum + owes(x), 0)) });
  return (
    <a className="btn btn-ghost btn-small" href={whatsappLink(m.phone, text)} target="_blank" rel="noreferrer" title={text}>
      <MessageCircle aria-hidden />
      {t.fees.remind}
    </a>
  );
}

/** What is coming up. `base`: the academy's pages, for the staff, who open the calendar and each event. */
export function UpcomingEvents({ academyId, base }: { academyId: string; base?: string }) {
  const t = useT();
  const events = useEvents(academyId);
  return (
    <section className="card" aria-labelledby="events-title">
      <div className="between">
        <h2 id="events-title">{t.academyCards.upcoming}</h2>
        {base ? (
          <Link to={`${base}/calendario`} className="link">
            {t.academyCards.calendar}
          </Link>
        ) : null}
      </div>
      <Loaded query={events}>
        {(list) =>
          list.length ? (
            <ul className="rows">
              {list.slice(0, 4).map((e) => (
                <EventRow key={e.id} event={e} base={base} />
              ))}
            </ul>
          ) : (
            <p className="muted">{t.academyCards.noEvents}</p>
          )
        }
      </Loaded>
    </section>
  );
}

/** Who was marked present most often this month, as bars sized with CSS. */
export function MonthRanking({ academyId, base }: { academyId: string; base: string }) {
  const t = useT();
  const ranking = useRanking(academyId);
  return (
    <section className="card" aria-labelledby="ranking-title">
      <h2 id="ranking-title">{t.academy.topMonth}</h2>
      <Loaded query={ranking}>
        {(rows) => {
          const top = Math.max(1, ...rows.map((r) => r.classes));
          return rows.length ? (
            <ol className="ranking">
              {rows.slice(0, 8).map((r, i) => (
                <li key={r.id}>
                  <Link to={`${base}/alunos/${r.id}`}>
                    {i + 1}. {r.name}
                  </Link>
                  <b>{r.classes}</b>
                  <i style={{ width: `${(r.classes / top) * 100}%` }} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">{t.academy.rankingEmpty}</p>
          );
        }}
      </Loaded>
    </section>
  );
}

export function MedalCount({ academyId }: { academyId: string }) {
  const t = useT();
  const medals = useMedals(academyId).data;
  if (!medals || medals.total.gold + medals.total.silver + medals.total.bronze === 0) return null;
  return (
    <section className="card" aria-labelledby="medals-title">
      <h2 id="medals-title">{t.academyCards.medals(medals.year)}</h2>
      <div className="tiles">
        {(["gold", "silver", "bronze"] as const).map((medal) => (
          <div key={medal} className="tile">
            <span className="num">{medals.total[medal]}</span>
            <span className="eyebrow">{t.result[medal]}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
