// The way into an academy: "/" opens the one the person runs, or the one they train at; without either (or
// at "/academia/buscar") it is the search, where a coach asks to join a staff and a person in charge
// registers their academy.
import { ChevronRight } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Link, Navigate, useLocation } from "react-router";

import { useAcademies, useMyAcademy, useOwnRecords } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useMe, useSave } from "@/lib/queries";
import { Button, Loaded, Page } from "@/ui/kit";

export default function FindAcademy() {
  const t = useT();
  const me = useMe().data;
  const { pathname } = useLocation();
  const [q, setQ] = useState("");
  const results = useAcademies(useDeferredValue(q.trim()));
  const join = useSave((id: string) => api(`/academies/${id}/join`, { method: "POST" }));
  const mine = me?.memberships ?? [];
  // Where the person is a student and not on the staff, each academy once (a parent has a record per child).
  const trains = [...new Map(useOwnRecords().map((r) => [r.academy.id, r.academy])).values()].filter((a) => !mine.some((m) => m.academy.id === a.id));

  // The one they run (the last one opened, when there are several) comes before a request still waiting for an answer.
  const home = (useMyAcademy() ?? mine.find((m) => m.status === "active") ?? mine[0])?.academy ?? trains[0];
  if (pathname !== "/academia/buscar" && home) return <Navigate to={`/academia/${home.slug}`} replace />;

  return (
    <Page title={t.findAcademy.title} back={home ? "/" : undefined}>
      {home ? (
        <ul className="menu">
          {mine.map((m) => (
            <li key={m.academy.id}>
              <Link to={`/academia/${m.academy.slug}`}>
                <span>{m.academy.name}</span>
                <small className="badge">{m.status === "pending" ? t.academy.requestSent : t.academy.role[m.role]}</small>
                <ChevronRight aria-hidden />
              </Link>
            </li>
          ))}
          {trains.map((a) => (
            <li key={a.id}>
              <Link to={`/academia/${a.slug}`}>
                <span>{a.name}</span>
                <small className="badge">{t.academy.role.student}</small>
                <ChevronRight aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="muted">{t.findAcademy.intro}</p>
      <input className="input" type="search" aria-label={t.findAcademy.search} placeholder={t.findAcademy.search} value={q} onChange={(e) => setQ(e.target.value)} />
      {join.error ? (
        <p className="form-error" role="alert">
          {errorText(join.error)}
        </p>
      ) : null}
      <Loaded query={results}>
        {(list) =>
          list.length ? (
            <ul className="rows">
              {list.map((a) => {
                const membership = mine.find((m) => m.academy.id === a.id);
                return (
                  <li key={a.id} className="row row-plain">
                    <Link to={`/academia/${a.slug}`} className="row-body" style={{ textDecoration: "none" }}>
                      <span className="row-title">{a.name}</span>
                      <span className="row-meta">{[a.city, t.findAcademy.students(a.studentCount)].filter(Boolean).join(" · ")}</span>
                    </Link>
                    {membership ? (
                      <small className="badge">{membership.status === "pending" ? t.academy.requestSent : t.academy.role[membership.role]}</small>
                    ) : (
                      <Button kind="ghost" small busy={join.isPending && join.variables === a.id} onClick={() => join.mutate(a.id)}>
                        {t.academy.askToJoin}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">{t.findAcademy.none}</p>
          )
        }
      </Loaded>

      <section className="card">
        <h2>{t.findAcademy.ownerTitle}</h2>
        <p className="muted">{t.findAcademy.ownerText}</p>
        <Link to="/academia/nova" className="btn btn-ghost">
          {t.findAcademy.register}
        </Link>
      </section>
    </Page>
  );
}
