// One academy's registration, for the reviewer: what was declared, who asked, academies that look
// like it, and the decision. Approving opens the academy; refusing sends the reason to the requester.
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { useAdminAcademy, type AdminAcademy } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { ago } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { academyReview } from "@/shared/domain";
import { Button, Field, Loaded, Page } from "@/ui/kit";

function Review({ a }: { a: AdminAcademy }) {
  const t = useT();
  const navigate = useNavigate();
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const review = useSave((input: object) => api(`/admin/academies/${a.id}/review`, { json: input }));
  const decide = (decision: "approve" | "reject") => {
    const { input, problem } = check(academyReview, { decision, note }, t);
    setProblem(problem);
    if (input) review.mutate(input, { onSuccess: () => navigate("/admin/academias", { replace: true }) });
  };
  const place = [a.address, a.postalCode, a.city, a.country].filter(Boolean).join(", ");
  const facts: [string, string | null][] = [
    [t.admin.field.affiliation, a.affiliation],
    [t.admin.field.address, place],
    [t.admin.field.phone, a.phone],
    [t.admin.field.email, a.email],
  ];

  return (
    <Page title={a.name} back="/admin/academias">
      <p>
        <small className="badge">{t.academyStatus[a.status]}</small>
      </p>
      <section className="card">
        <h2>{t.admin.academyData}</h2>
        <dl className="facts">
          {facts.map(([label, value]) =>
            value ? (
              <div key={label} style={{ display: "contents" }}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
        <p className="between" style={{ justifyContent: "flex-start", flexWrap: "wrap" }}>
          <a className="link" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${a.name}, ${place}`)}`} target="_blank" rel="noreferrer">
            {t.admin.searchMap}
          </a>
          {a.website ? (
            <a className="link" href={a.website} target="_blank" rel="noreferrer">
              {a.website}
            </a>
          ) : null}
          {a.instagram ? (
            <a className="link" href={`https://instagram.com/${a.instagram}`} target="_blank" rel="noreferrer">
              @{a.instagram}
            </a>
          ) : null}
        </p>
      </section>

      <section className="card">
        <h2>{t.admin.requester}</h2>
        {a.requester ? (
          <dl className="facts">
            <dt>{t.admin.field.name}</dt>
            <dd>
              {a.requester.name}
              {a.requester.username ? ` (@${a.requester.username})` : ""}
            </dd>
            <dt>{t.admin.accountEmail}</dt>
            <dd>{a.requester.email}</dd>
            <dt>{t.admin.accountCreated}</dt>
            <dd>
              {ago(a.requester.accountCreatedAt)} · {t.admin.academiesRegistered(a.requester.academiesRegistered)}
            </dd>
            <dt>{t.admin.declaredRole}</dt>
            <dd>{a.requesterRole ? t.requesterRole[a.requesterRole] : "—"}</dd>
          </dl>
        ) : (
          <p className="muted">{t.admin.accountDeleted}</p>
        )}
        <h3>{t.admin.howToConfirm}</h3>
        <p className="pre">{a.proof}</p>
      </section>

      <section className="card">
        <h2>{t.admin.similar}</h2>
        {a.similar.length ? (
          <ul className="menu">
            {a.similar.map((s) => (
              <li key={s.id}>
                <Link to={`/admin/academias/${s.id}`}>
                  <span>{[s.name, s.city].filter(Boolean).join(" · ")}</span>
                  <small className="badge">{t.academyStatus[s.status]}</small>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t.admin.noSimilar}</p>
        )}
      </section>

      <section className="card">
        <h2>{t.admin.decision}</h2>
        {a.status === "pending" ? (
          <>
            <p className="muted">{t.admin.decisionHint}</p>
            <Field label={t.admin.ownerNote}>
              <textarea
                className="input"
                placeholder={t.admin.ownerNotePlaceholder}
                maxLength={1000}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setProblem(null);
                }}
              />
            </Field>
            {problem || review.error ? (
              <p className="form-error" role="alert">
                {problem ?? errorText(review.error)}
              </p>
            ) : null}
            <div className="dialog-actions">
              <Button kind="danger" disabled={review.isPending} onClick={() => decide("reject")}>
                {t.admin.rejectAcademy}
              </Button>
              <Button busy={review.isPending} onClick={() => decide("approve")}>
                {t.admin.approve}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="muted">{t.admin.alreadyReviewed}</p>
            {a.reviewNote ? <p className="pre">{t.admin.note(a.reviewNote)}</p> : null}
          </>
        )}
      </section>
    </Page>
  );
}

export default function AdminAcademyPage() {
  const { id = "" } = useParams();
  const academy = useAdminAcademy(id);
  return <Loaded query={academy}>{(a) => <Review key={a.id} a={a} />}</Loaded>;
}
