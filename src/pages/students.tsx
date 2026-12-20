// The academy's students: records the staff keep, not accounts. Search, who is active and who left,
// how often each one came in the last 30 days and when they last did, how far they are from the next
// stripe or belt, where their fees stand (for the owner) and who stopped coming.
import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";

import { isOwner, useAcademy, useBilling, useInactive, useStudents } from "@/lib/academy";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useToday } from "@/lib/today";
import { frozenIn, readyToGraduate } from "@/shared/domain";
import { StatusBadge } from "@/ui/academy-cards";
import { Avatar, BeltBar, Chips, Loaded, Page, PersonRow } from "@/ui/kit";

/** Active students with no presence on the roll calls for a while, with the phone to call them back. */
function Missing({ id }: { id: string }) {
  const t = useT();
  const inactive = useInactive(id).data;
  if (!inactive?.students.length) return null;
  return (
    <section className="card" aria-labelledby="missing-title">
      <div className="between">
        <h2 id="missing-title">{t.academyCards.missing}</h2>
        <small className="badge">{t.academyCards.missingBadge(inactive.students.length, inactive.days)}</small>
      </div>
      <ul className="rows rows-grid">
        {inactive.students.map((s) => (
          <PersonRow
            key={s.id}
            person={s}
            meta={
              <>
                {s.lastSeen ? t.academyCards.lastSeen(ago(s.lastSeen)) : t.academyCards.neverSeen}
                {s.phone ? (
                  <>
                    {" · "}
                    <a className="link" href={`tel:${s.phone.replace(/[^+\d]/g, "")}`}>
                      {s.phone}
                    </a>
                  </>
                ) : null}
              </>
            }
          />
        ))}
      </ul>
      <p className="muted">{t.academyCards.missingHint}</p>
    </section>
  );
}

export default function Students() {
  const t = useT();
  const { id = "" } = useParams();
  const base = `/academia/${id}`;
  const students = useStudents(id);
  const month = useToday().slice(0, 7);
  // Fees are the owner's alone: a coach's list carries no word of them.
  const academy = useAcademy(id).data;
  const fees = useBilling(id, !!academy && isOwner(academy)).data?.students;
  const [q, setQ] = useState("");
  const [showing, setShowing] = useState<"active" | "left">("active");
  return (
    <Page
      wide
      title={t.nav.students}
      action={
        <span className="head-actions">
          <Link to={`${base}/experimentais`} className="btn btn-ghost btn-small">
            {t.trials.nav}
          </Link>
          <Link to={`${base}/alunos/novo`} className="btn btn-primary btn-small">
            <Plus aria-hidden /> {t.students.add}
          </Link>
        </span>
      }
    >
      <Loaded query={students}>
        {(list) => {
          if (!list.length)
            return (
              <div className="state">
                <strong>{t.students.none}</strong>
                <p className="muted">{t.students.noneText}</p>
              </div>
            );
          const left = list.filter((s) => !s.active);
          const shown = list.filter((s) => s.active === (showing === "active") && s.name.toLowerCase().includes(q.trim().toLowerCase()));
          return (
            <>
              <div className="toolbar">
                <input className="input" type="search" aria-label={t.rollCall.searchStudent} placeholder={t.rollCall.searchStudent} value={q} onChange={(e) => setQ(e.target.value)} />
                {left.length ? (
                  <Chips
                    label={t.nav.students}
                    hideLabel
                    value={showing}
                    options={[
                      {
                        value: "active",
                        label: t.students.active(list.length - left.length),
                      },
                      { value: "left", label: t.students.left(left.length) },
                    ]}
                    onChange={setShowing}
                  />
                ) : null}
                {/* Here and not in the page's head: a phone has no room for a third button beside the title. */}
                <span className="row-actions">
                  <Link to={`${base}/graduacao`} className="btn btn-ghost btn-small">
                    {t.students.graduation}
                  </Link>
                </span>
              </div>
              {shown.length ? (
                <ul className="rows rows-grid">
                  {shown.map((s) => {
                    const rank = { classes: s.rankClasses, needed: s.rankNeeded };
                    const fee = fees?.find((m) => m.id === s.id);
                    return (
                      <li key={s.id}>
                        <Link to={`${base}/alunos/${s.id}`} className="row row-person">
                          <Avatar name={s.name} url={null} />
                          <span className="row-body">
                            <span className="row-title">{s.name}</span>
                            <span className="row-meta">
                              {s.active
                                ? [t.academy.attendance30d(s.attendance30d), s.lastSeen ? t.students.lastSeen(ago(s.lastSeen)) : null, rank.needed && !readyToGraduate(rank) ? t.graduation.progress(rank.classes, rank.needed) : null].filter(Boolean).join(" · ")
                                : t.students.leftBadge}
                            </span>
                            <BeltBar belt={s.belt} stripes={s.stripes} />
                          </span>
                          <span className="row-actions">
                            {s.active && readyToGraduate(rank) ? <small className="badge badge-ok">{t.graduation.readyBadge}</small> : null}
                            {/* The fees' badge already says "on hold" to the owner. */}
                            {fee ? <StatusBadge status={fee.status} /> : s.active && frozenIn(s, month) ? <small className="badge">{t.students.frozenBadge}</small> : null}
                            {/* With the badges, so that a narrow row wraps them together. */}
                            <ChevronRight aria-hidden />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="muted">{t.students.noMatch}</p>
              )}
              {showing === "active" ? <Missing id={id} /> : null}
            </>
          );
        }}
      </Loaded>
    </Page>
  );
}
