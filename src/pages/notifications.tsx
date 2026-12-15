// What happened that concerns the person: someone asked to join their staff, their academy passed
// review. Opening the list marks it all as read.
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Link } from "react-router";

import { useNotifications, type Notification } from "@/lib/academy";
import { api } from "@/lib/api";
import { when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Avatar, Loaded, Page } from "@/ui/kit";

/** Where a notification leads; its target is the academy it is about. */
function destination(n: Notification) {
  switch (n.type) {
    case "academy_submitted":
      return `/admin/academias/${n.targetId}`;
    case "content_removed":
      return "/termos";
    case "report_resolved":
      return null;
    case "trial_request":
      return `/academia/${n.targetId}/experimentais`;
    default:
      return n.targetId ? `/academia/${n.targetId}` : null;
  }
}

export default function Notifications() {
  const t = useT();
  const client = useQueryClient();
  const list = useNotifications();
  // Only the counter on the bell is read again: this visit keeps showing which ones were new.
  useEffect(() => {
    api("/me/notifications/read", { method: "POST" }).then(
      () => client.invalidateQueries({ queryKey: ["me"] }),
      () => {},
    );
  }, [client]);

  return (
    <Page title={t.nav.notifications} back="/">
      <Loaded query={list}>
        {(items) =>
          items.length ? (
            <ul className="rows">
              {items.map((n) => {
                const to = destination(n);
                const className = `row row-person${n.readAt ? "" : " is-unread"}`;
                const body = (
                  <>
                    <Avatar name={n.actor?.name ?? "Rolar"} url={n.actor?.avatarUrl ?? null} />
                    <span className="row-body">
                      <span>
                        <strong>{n.actor?.name ?? t.notifications.someone}</strong> {t.notifications.types[n.type]}
                      </span>
                      <span className="row-meta" style={{ display: "block" }}>
                        {when(n.createdAt)}
                      </span>
                    </span>
                    <span />
                  </>
                );
                return (
                  <li key={n.id}>
                    {to ? (
                      <Link to={to} className={className}>
                        {body}
                      </Link>
                    ) : (
                      <div className={className}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="state">
              <strong>{t.notifications.empty}</strong>
              <p className="muted">{t.notifications.emptyText}</p>
            </div>
          )
        }
      </Loaded>
    </Page>
  );
}
