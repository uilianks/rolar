// The frame around the signed-in screens: a bar at the bottom on a phone and on a tablet standing up,
// a rail on the left on a tablet lying down and on a computer (app.css decides which). It carries the
// sections of the academy on screen (lib/academy.ts says which, for someone who runs more than one);
// without one, only the way in: for a student, the academy they train at.
import { Building2, CalendarDays, ChartColumn, Clock, Handshake, House, Settings, Users, Wallet } from "lucide-react";
import { NavLink, Outlet } from "react-router";

import { useMyAcademy, useOwnRecords } from "@/lib/academy";
import { useT } from "@/lib/i18n";

export function Shell() {
  const t = useT();
  const mine = useMyAcademy();
  const base = mine ? `/academia/${mine.academy.slug}` : null;
  const owner = mine?.role === "owner";
  const trains = useOwnRecords()[0]?.academy;
  const items = [
    { to: base ?? (trains ? `/academia/${trains.slug}` : "/"), icon: House, label: t.nav.home, end: true },
    ...(base
      ? [
          { to: `${base}/sobre`, icon: Building2, label: t.nav.academy },
          { to: `${base}/alunos`, icon: Users, label: t.nav.students },
          // A phone's bar has no room for it: there, trial classes open from the students' list and the first screen.
          { to: `${base}/experimentais`, icon: Handshake, label: t.trials.nav, wide: true },
          // With fees a phone's bar would hold six: there the owner opens the timetable from the academy's tab.
          { to: `${base}/horarios`, icon: Clock, label: t.academy.schedule, wide: owner },
          {
            to: `${base}/calendario`,
            icon: CalendarDays,
            label: t.academyCards.calendar,
          },
          // Money is the owner's alone. A phone's bar keeps the overview, which leads to the fees.
          ...(owner
            ? [
                { to: `${base}/mensalidades`, icon: Wallet, label: t.academy.fees, wide: true },
                { to: `${base}/financeiro`, icon: ChartColumn, label: t.nav.finance },
              ]
            : []),
        ]
      : []),
    // A phone's bar has little room: there, settings open from the academy's page.
    { to: "/ajustes", icon: Settings, label: t.nav.settings, wide: !!base },
  ];
  return (
    <div className="shell">
      <nav className="nav" aria-label={t.app.menu}>
        <span className="brand" aria-hidden>
          Rolar
        </span>
        {items.map(({ to, icon: Icon, label, ...item }) => (
          <NavLink key={to} to={to} end={"end" in item} className={"wide" in item && item.wide ? "only-wide" : undefined}>
            <Icon aria-hidden />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
