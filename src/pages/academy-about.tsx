// What an academy is and how it is going, for the people who run it: its numbers, who came today, the
// week's classes, who has been coming, the medals and the team. Someone who runs more than one academy
// switches between them here; each has its own.
import { ChevronRight, Search, UserMinus } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router";

import { isOwner, isStaff, useAcademy, useClasses, usePresentToday, useStaff, type Academy, type StaffMember } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useMe, useSave } from "@/lib/queries";
import { AcademySwitch, Location, MedalCount, MonthRanking } from "@/ui/academy-cards";
import { Avatar, BeltBar, Button, Confirm, Loaded, Page, PersonRow } from "@/ui/kit";

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];

/** The academy at a glance; a number leads to its list where there is one. */
function Numbers({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const present = usePresentToday(a.id).data;
  const classes = useClasses(a.id).data;
  const staff = useStaff(a.id).data;
  const tiles = [
    { label: t.nav.students, value: a.studentCount, to: `${base}/alunos` },
    { label: t.academy.presentToday, value: present?.length },
    { label: t.academy.classesPerWeek, value: classes?.length, to: `${base}/horarios` },
    { label: t.academy.team, value: staff?.filter((m) => m.status === "active").length },
  ];
  return (
    <div className="tiles tiles-wide">
      {tiles.map(({ label, value, to }) => {
        const body = (
          <>
            <span className="num">{value ?? "–"}</span>
            <span className="eyebrow">{label}</span>
          </>
        );
        return to ? (
          <Link key={label} to={to} className="tile">
            {body}
          </Link>
        ) : (
          <div key={label} className="tile">
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** Who was marked present today, by a coach or by themselves at the bench (pages/kiosk.tsx). */
function PresentToday({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const present = usePresentToday(a.id);
  return (
    <section className="card" aria-labelledby="present-title">
      <h2 id="present-title">{t.academy.presentToday}</h2>
      <Loaded query={present}>
        {(list) =>
          list.length ? (
            <ul className="rows">
              {list.map((s) => (
                <li key={s.id}>
                  <Link to={`${base}/alunos/${s.id}`} className="row row-person">
                    <Avatar name={s.name} url={null} />
                    <span className="row-body">
                      <span className="row-title">{s.name}</span>
                      <BeltBar belt={s.belt} stripes={s.stripes} />
                    </span>
                    <ChevronRight aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t.academy.nobodyToday}</p>
          )
        }
      </Loaded>
    </section>
  );
}

/** The week's classes in short, a line per day; they are changed on the timetable's own page. */
function WeekClasses({ a, base }: { a: Academy; base: string }) {
  const t = useT();
  const classes = useClasses(a.id);
  return (
    <section className="card" aria-labelledby="week-title">
      <div className="between">
        <h2 id="week-title">{t.academy.schedule}</h2>
        <Link to={`${base}/horarios`} className="link">
          {t.academy.seeAll}
        </Link>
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
            <p className="muted">{t.academy.noSchedule}</p>
          )
        }
      </Loaded>
    </section>
  );
}

/** The owner and the coaches. The owner accepts or declines who asked to join, and removes a coach. */
function Team({ a }: { a: Academy }) {
  const t = useT();
  const owner = isOwner(a);
  const staff = useStaff(a.id);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const accept = useSave((userId: string) => api(`/academies/${a.id}/staff/${userId}`, { method: "PUT" }));
  const remove = useSave((userId: string) => api(`/academies/${a.id}/staff/${userId}`, { method: "DELETE" }));
  return (
    <section className="card" aria-labelledby="team-title">
      <h2 id="team-title">{t.academy.team}</h2>
      {accept.error || remove.error ? (
        <p className="form-error" role="alert">
          {errorText(accept.error ?? remove.error)}
        </p>
      ) : null}
      <Loaded query={staff}>
        {(list) => (
          <ul className="rows">
            {list.map((m) =>
              m.status === "pending" ? (
                <PersonRow key={m.id} person={m} meta={t.academy.wantsToJoin}>
                  <Button kind="quiet" small disabled={remove.isPending} onClick={() => remove.mutate(m.id)}>
                    {t.academy.decline}
                  </Button>
                  <Button small disabled={accept.isPending} onClick={() => accept.mutate(m.id)}>
                    {t.academy.accept}
                  </Button>
                </PersonRow>
              ) : (
                <PersonRow key={m.id} person={m} meta={t.academy.role[m.role]}>
                  {owner && m.role === "coach" ? (
                    <button type="button" className="icon-btn" aria-label={t.academy.removeTitle(m.name)} onClick={() => setRemoving(m)}>
                      <UserMinus aria-hidden />
                    </button>
                  ) : null}
                </PersonRow>
              ),
            )}
          </ul>
        )}
      </Loaded>
      {owner ? <p className="muted">{t.academy.teamHint}</p> : null}
      <Confirm
        open={!!removing}
        title={removing ? t.academy.removeTitle(removing.name) : ""}
        text={t.academy.removeText}
        confirmLabel={t.common.remove}
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing.id, { onSettled: () => setRemoving(null) })}
        onClose={() => setRemoving(null)}
      />
    </section>
  );
}

function View({ a }: { a: Academy }) {
  const t = useT();
  const me = useMe().data;
  const [leaving, setLeaving] = useState(false);
  const base = `/academia/${a.slug}`;
  const leave = useSave(() => api(`/academies/${a.id}/staff/${me?.user.id}`, { method: "DELETE" }));
  return (
    <Page
      wide
      title={a.name}
      action={
        <Link to="/academia/buscar" className="icon-btn" aria-label={t.academy.searchAcademies}>
          <Search aria-hidden />
        </Link>
      }
    >
      <p className="muted">{[a.affiliation, a.city, a.membership && t.academy.role[a.membership.role]].filter(Boolean).join(" · ")}</p>
      <AcademySwitch current={a.slug} to={(slug) => `/academia/${slug}/sobre`} />
      <Numbers a={a} base={base} />
      <div className="split split-upright">
        <div className="stack">
          <PresentToday a={a} base={base} />
          <WeekClasses a={a} base={base} />
        </div>
        <div className="stack">
          <MonthRanking academyId={a.id} base={base} />
          <MedalCount academyId={a.id} />
          <Team a={a} />
          <Location a={a} />
          {isOwner(a) ? null : (
            <Button kind="quiet" onClick={() => setLeaving(true)}>
              {t.academy.leaveTitle(a.name).replace("?", "")}
            </Button>
          )}
        </div>
      </div>
      {leave.error ? (
        <p className="form-error" role="alert">
          {errorText(leave.error)}
        </p>
      ) : null}
      <Confirm
        open={leaving}
        title={t.academy.leaveTitle(a.name)}
        text={t.academy.leaveText}
        confirmLabel={t.academy.leave}
        busy={leave.isPending}
        onConfirm={() => leave.mutate(undefined, { onSuccess: () => setLeaving(false) })}
        onClose={() => setLeaving(false)}
      />
    </Page>
  );
}

/** Only for the staff: anyone else gets the academy's first screen, which says what it is. */
export default function AcademyAboutPage() {
  const { id = "" } = useParams();
  const academy = useAcademy(id);
  return <Loaded query={academy}>{(a) => (isStaff(a) ? <View a={a} /> : <Navigate to={`/academia/${a.slug}`} replace />)}</Loaded>;
}
