// For the people who review academies: the queue of registrations and the ones already decided.
import { useState } from "react";
import { Link } from "react-router";

import { useAdminAcademies } from "@/lib/academy";
import { ago } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { AcademyStatus } from "@/shared/domain";
import { Chips, Loaded, Page } from "@/ui/kit";

export default function AdminAcademies() {
  const t = useT();
  const [status, setStatus] = useState<AcademyStatus>("pending");
  const list = useAdminAcademies(status);
  return (
    <Page title={t.admin.verifyTitle} back="/ajustes">
      <p className="muted">{t.admin.verifyText}</p>
      <Chips
        label={t.admin.academies}
        hideLabel
        value={status}
        options={[
          { value: "pending", label: t.admin.pendingTab },
          { value: "approved", label: t.admin.approvedTab },
          { value: "rejected", label: t.admin.rejectedTab },
        ]}
        onChange={setStatus}
      />
      <Loaded query={list}>
        {(rows) =>
          rows.length ? (
            <ul className="rows">
              {rows.map((a) => (
                <li key={a.id}>
                  <Link to={`/admin/academias/${a.id}`} className="row row-plain">
                    <span className="row-body">
                      <span className="row-title">{a.name}</span>
                      <span className="row-meta">
                        {[a.city, a.requester?.name ? t.admin.by(a.requester.name) : null, a.reviewedAt ? t.admin.reviewed(ago(a.reviewedAt)) : t.admin.submitted(ago(a.submittedAt))].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <small className="badge">{t.academyStatus[a.status]}</small>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{status === "pending" ? t.admin.nothingToReview : t.admin.noAcademies}</p>
          )
        }
      </Loaded>
    </Page>
  );
}
