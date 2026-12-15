// The academy's month: on each day the weekly classes (some called off, some with their topic) and the
// events. The address keeps the chosen day, so a notification can point straight at it.
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router";

import { isStaff, useAcademy, useCalendar, type Academy } from "@/lib/academy";
import { dayLong, isoWeekday, monthYear, ymd } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useToday } from "@/lib/today";
import { addMonths } from "@/shared/domain";
import { ClassRow, EventRow } from "@/ui/academy-cards";
import { Loaded, Page } from "@/ui/kit";

const noon = (date: string) => new Date(`${date}T12:00:00`);

function Month({ a }: { a: Academy }) {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const today = useToday();
  const asked = params.get("dia") ?? "";
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(noon(asked).getTime()) ? asked : today;
  const month = selected.slice(0, 7);
  const first = noon(`${month}-01`);
  const days = Array.from(
    {
      length: new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(),
    },
    (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
  );
  const calendar = useCalendar(a.id, days[0], days[days.length - 1]);
  const staff = isStaff(a);
  const base = `/academia/${a.slug}`;
  const go = (date: string) => setParams({ dia: date }, { replace: true });

  return (
    <Page
      wide
      title={t.academyCards.calendar}
      back={base}
      action={
        staff ? (
          <Link to={`${base}/eventos/novo?dia=${selected}`} className="icon-btn" aria-label={t.academyCards.newEvent}>
            <Plus aria-hidden />
          </Link>
        ) : null
      }
    >
      {/* With room (a tablet lying down) app.css puts the month on the left and the chosen day on the right. */}
      <div className="split month">
        <div className="between">
          <button type="button" className="icon-btn" style={{ margin: 0 }} aria-label={t.calendar.prevMonth} onClick={() => go(`${addMonths(month, -1)}-01`)}>
            <ChevronLeft aria-hidden />
          </button>
          <h2>{monthYear(month)}</h2>
          <button type="button" className="icon-btn" style={{ margin: 0 }} aria-label={t.calendar.nextMonth} onClick={() => go(`${addMonths(month, 1)}-01`)}>
            <ChevronRight aria-hidden />
          </button>
        </div>
        <Loaded query={calendar}>
          {(c) => {
            // The API sends the weekly timetable once; each date takes its weekday's classes, and an
            // occurrence says what was different on that date (called off, or what was taught).
            const classesOn = (date: string) =>
              c.classes
                .filter((k) => k.weekday === isoWeekday(noon(date)))
                .map((k) => ({
                  class: k,
                  occurrence: c.occurrences.find((o) => o.classId === k.id && o.date === date),
                }));
            const eventsOn = (date: string) => c.events.filter((e) => ymd(new Date(e.startsAt)) === date);
            const classes = classesOn(selected);
            const events = eventsOn(selected);
            return (
              <>
                <div className="cal">
                  {[1, 2, 3, 4, 5, 6, 7].map((day) => (
                    <span key={day}>{t.weekdayShort[day]}</span>
                  ))}
                  {Array.from({ length: isoWeekday(first) - 1 }, (_, i) => (
                    <span key={`blank-${i}`} />
                  ))}
                  {days.map((date) => {
                    const dayClasses = classesOn(date);
                    const dayEvents = eventsOn(date);
                    return (
                      <button
                        key={date}
                        type="button"
                        className={date === today ? "is-today" : undefined}
                        aria-pressed={date === selected}
                        aria-label={t.calendar.dayA11y(Number(date.slice(8)), dayClasses.length, dayEvents.length)}
                        onClick={() => go(date)}
                      >
                        {Number(date.slice(8))}
                        <span className="cal-dots">
                          {dayClasses.length ? <i className={dayClasses.every((k) => k.occurrence?.cancelled) ? "is-off" : undefined} /> : null}
                          {dayEvents.length ? <i className="is-event" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <section className="stack" aria-labelledby="day-title">
                  <h2 id="day-title">{dayLong(selected)}</h2>
                  {classes.length || events.length ? (
                    <ul className="rows">
                      {events.map((e) => (
                        <EventRow key={e.id} event={e} base={base} />
                      ))}
                      {classes.map(({ class: k, occurrence }) => (
                        <ClassRow
                          key={k.id}
                          c={k}
                          to={staff ? `${base}/chamada/${k.id}/${selected}` : undefined}
                          off={occurrence?.cancelled}
                          note={occurrence?.cancelled ? [t.calendar.cancelled, occurrence.note].filter(Boolean).join(": ") : occurrence?.topic ? t.calendar.topic(occurrence.topic) : null}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">{t.calendar.nothing}</p>
                  )}
                </section>
              </>
            );
          }}
        </Loaded>
      </div>
    </Page>
  );
}

export default function AcademyCalendar() {
  const { id = "" } = useParams();
  const academy = useAcademy(id);
  return <Loaded query={academy}>{(a) => <Month a={a} />}</Loaded>;
}
