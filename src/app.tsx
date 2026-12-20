// Every address of the app and who may open it. Screens load on demand, so the first visit only
// downloads the one it shows.
import type { ComponentType } from "react";
import { createBrowserRouter, Link, Navigate, Outlet, useLocation } from "react-router";

import { ApiError } from "./lib/api";
import { useT } from "./lib/i18n";
import { useMe } from "./lib/queries";
import { Failed } from "./ui/kit";
import { Shell } from "./ui/shell";

const page = (load: () => Promise<{ default: ComponentType }>) => ({ lazy: async () => ({ Component: (await load()).default }) });

function Splash() {
  return (
    <div className="splash">
      <span className="wordmark">Rolar</span>
    </div>
  );
}

/**
 * The door to the signed-in screens. Only "not signed in" sends to the login and only a missing profile
 * sends to the sign-up form: a server or network failure shows an error with a retry, never one of those.
 */
function Gate() {
  const me = useMe();
  const { pathname, search } = useLocation();
  // Checked first: a session that ended keeps the last answer in memory next to the new 401.
  // The address asked for survives the login, so a link someone shared lands where it pointed.
  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to={pathname === "/" ? "/entrar" : `/entrar?next=${encodeURIComponent(pathname + search)}`} replace />;
  // This device is with the students (pages/kiosk.tsx): the API gives it their roll call and nothing else.
  if (me.error instanceof ApiError && me.error.status === 423) return <Navigate to="/chamada" replace />;
  if (me.data) {
    const onboarding = pathname === "/bem-vindo";
    if (!me.data.profile && !onboarding) return <Navigate to="/bem-vindo" replace />;
    if (me.data.profile && onboarding) return <Navigate to="/" replace />;
    return <Outlet />;
  }
  if (me.isPending) return <Splash />;
  return (
    <div className="splash">
      <Failed error={me.error} retry={() => void me.refetch()} />
    </div>
  );
}

function NotFound() {
  const t = useT();
  return (
    <div className="splash">
      <h1>{t.app.notFound}</h1>
      <Link to="/" className="btn btn-primary">
        {t.app.goHome}
      </Link>
    </div>
  );
}

export const router = createBrowserRouter([
  {
    HydrateFallback: Splash,
    children: [
      { path: "/entrar", ...page(() => import("./pages/sign-in")) },
      { path: "/termos", ...page(() => import("./pages/terms")) },
      { path: "/privacidade", ...page(() => import("./pages/privacy")) },
      { path: "/chamada", ...page(() => import("./pages/kiosk")) },
      // Open to anyone: the academies with a public page, and each one's page with its trial-class form.
      { path: "/a", ...page(() => import("./pages/academies-public")) },
      { path: "/a/:slug", ...page(() => import("./pages/trial")) },
      {
        Component: Gate,
        children: [
          { path: "/bem-vindo", ...page(() => import("./pages/onboarding")) },
          {
            Component: Shell,
            children: [
              { path: "/", ...page(() => import("./pages/academy-find")) },
              { path: "/ajustes", ...page(() => import("./pages/settings")) },
              { path: "/notificacoes", ...page(() => import("./pages/notifications")) },
              { path: "/academia", ...page(() => import("./pages/academy-find")) },
              { path: "/academia/buscar", ...page(() => import("./pages/academy-find")) },
              { path: "/academia/nova", ...page(() => import("./pages/academy-form")) },
              { path: "/academia/:id", ...page(() => import("./pages/academy")) },
              { path: "/academia/:id/sobre", ...page(() => import("./pages/academy-about")) },
              { path: "/academia/:id/cadastro", ...page(() => import("./pages/academy-form")) },
              { path: "/academia/:id/alunos", ...page(() => import("./pages/students")) },
              { path: "/academia/:id/experimentais", ...page(() => import("./pages/academy-trials")) },
              { path: "/academia/:id/graduacao", ...page(() => import("./pages/graduation")) },
              { path: "/academia/:id/alunos/novo", ...page(() => import("./pages/student-form")) },
              { path: "/academia/:id/alunos/:studentId", ...page(() => import("./pages/student")) },
              { path: "/academia/:id/alunos/:studentId/editar", ...page(() => import("./pages/student-form")) },
              { path: "/academia/:id/horarios", ...page(() => import("./pages/academy-schedule")) },
              { path: "/academia/:id/chamada/:classId/:date", ...page(() => import("./pages/roll-call")) },
              { path: "/academia/:id/calendario", ...page(() => import("./pages/academy-calendar")) },
              { path: "/academia/:id/eventos/novo", ...page(() => import("./pages/event-form")) },
              { path: "/academia/:id/eventos/:eventId", ...page(() => import("./pages/event")) },
              { path: "/academia/:id/eventos/:eventId/editar", ...page(() => import("./pages/event-form")) },
              { path: "/academia/:id/mensalidades", ...page(() => import("./pages/academy-fees")) },
              { path: "/academia/:id/financeiro", ...page(() => import("./pages/academy-finance")) },
              { path: "/admin/academias", ...page(() => import("./pages/admin-academies")) },
              { path: "/admin/academias/:id", ...page(() => import("./pages/admin-academy")) },
            ],
          },
        ],
      },
      { path: "*", Component: NotFound },
    ],
  },
]);
