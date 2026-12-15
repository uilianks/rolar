// Trial classes, for the academy's staff: the requests visitors made on the public page (confirm, mark
// who came, make the student's record) and, for the owner, the page itself: on or off, its address, its QR.
import { Check, Copy, ExternalLink, MessageCircle, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { encode } from "uqr";

import { isOwner, isStaff, useAcademy, useTrials, type Academy, type Trial } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { dayLong } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { TRIAL_KEPT_DAYS, whatsappLink, type TrialStatus } from "@/shared/domain";
import { Avatar, Button, Confirm, Loaded, Page } from "@/ui/kit";

/** The address as a QR code, drawn once as a PNG: the same picture is shown and downloaded. */
function qrPng(text: string) {
  const { data } = encode(text, { ecc: "M", border: 4 });
  const scale = 12;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = data.length * scale;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "#000";
  data.forEach((row, y) => row.forEach((on, x) => on && g.fillRect(x * scale, y * scale, scale, scale)));
  return canvas.toDataURL("image/png");
}

/** The public page: the owner turns it on and off; once on, its address and QR are there to be shared. */
function PublicPageCard({ a }: { a: Academy }) {
  const t = useT();
  const url = `${location.origin}/a/${a.slug}`;
  const qr = useMemo(() => (a.trialsOpen ? qrPng(url) : null), [a.trialsOpen, url]);
  const [copied, setCopied] = useState(false);
  const setOpen = useSave((open: boolean) => api(`/academies/${a.id}/public-page`, { method: "PUT", json: { open } }));
  const copy = () =>
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  return (
    <section className="card" aria-labelledby="public-title">
      <h2 id="public-title">{t.trials.publicPage}</h2>
      {isOwner(a) ? (
        <label className="toggle">
          <span>
            {t.trials.open}
            <small className="muted" style={{ display: "block" }}>
              {t.trials.openHint}
            </small>
          </span>
          <input type="checkbox" checked={a.trialsOpen} disabled={setOpen.isPending} onChange={(e) => setOpen.mutate(e.target.checked)} />
        </label>
      ) : a.trialsOpen ? null : (
        <p className="muted">{t.trials.closed}</p>
      )}
      {setOpen.error ? (
        <p className="form-error" role="alert">
          {errorText(setOpen.error)}
        </p>
      ) : null}
      {qr ? (
        <>
          <div>
            <small className="muted">{t.trials.address}</small>
            <p style={{ overflowWrap: "anywhere" }}>
              <strong>{url.replace(/^https?:\/\//, "")}</strong>
            </p>
          </div>
          <div className="row-actions" style={{ justifyContent: "flex-start" }}>
            <Button kind="ghost" small icon={copied ? Check : Copy} onClick={copy}>
              {copied ? t.trials.copied : t.trials.copy}
            </Button>
            <a className="btn btn-ghost btn-small" href={url} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden />
              {t.trials.openPage}
            </a>
          </div>
          <div className="qr">
            <img src={qr} alt={t.trials.qr} />
            <small className="muted">{t.trials.qrHint}</small>
            <a className="link" href={qr} download={`qr-${a.slug}.png`}>
              {t.trials.downloadQr}
            </a>
          </div>
          <small className="muted">{t.trials.classesHint}</small>
        </>
      ) : null}
    </section>
  );
}

function TrialRow({ a, r, today }: { a: Academy; r: Trial; today: string }) {
  const t = useT();
  const base = `/academia/${a.slug}`;
  const path = `/academies/${a.id}/trials/${r.id}`;
  const set = useSave((status: TrialStatus) => api(path, { method: "PATCH", json: { status } }));
  const remove = useSave(() => api(path, { method: "DELETE" }));
  const [removing, setRemoving] = useState(false);
  const waiting = r.status === "pending" || r.status === "confirmed";
  const message = t.trials.confirmMessage({ academy: a.name, name: r.name.split(" ")[0], class: r.title, day: dayLong(r.date), time: r.startTime });
  return (
    <li className="row row-person">
      <Avatar name={r.name} url={null} />
      <span className="row-body row-lines">
        <span className="row-title">{r.name}</span>
        <span className="row-meta">
          {r.title} · {t.trials.when(dayLong(r.date), r.startTime)}
        </span>
        <a className="link" href={`tel:${r.phone.replace(/[^+\d]/g, "")}`}>
          {r.phone}
        </a>
        {r.note ? <span className="row-meta">{r.note}</span> : null}
        {set.error || remove.error ? (
          <span className="form-error" role="alert">
            {errorText(set.error ?? remove.error)}
          </span>
        ) : null}
      </span>
      <span className="row-actions">
        <small className={`badge${r.status === "pending" ? " badge-alert" : r.status === "came" || r.status === "joined" ? " badge-ok" : ""}`}>{t.trials.status[r.status]}</small>
        {/* Tapping the link opens WhatsApp with the confirmation written, and the request counts as confirmed. */}
        {r.status === "pending" && r.date >= today ? (
          <>
            <a className="btn btn-ghost btn-small" href={whatsappLink(r.phone, message)} target="_blank" rel="noreferrer" title={message} onClick={() => set.mutate("confirmed")}>
              <MessageCircle aria-hidden />
              {t.trials.confirm}
            </a>
            <button type="button" className="link" onClick={() => set.mutate("confirmed")}>
              {t.trials.confirmed}
            </button>
          </>
        ) : null}
        {waiting && r.date <= today ? (
          <>
            <Button kind="ghost" small onClick={() => set.mutate("came")}>
              {t.trials.came}
            </Button>
            <Button kind="ghost" small onClick={() => set.mutate("missed")}>
              {t.trials.missed}
            </Button>
          </>
        ) : null}
        {r.status === "came" ? (
          <>
            <Link className="btn btn-primary btn-small" to={`${base}/alunos/novo?experimental=${r.id}`}>
              {t.trials.makeStudent}
            </Link>
            <button type="button" className="link" onClick={() => set.mutate("missed")}>
              {t.trials.missed}
            </button>
          </>
        ) : null}
        {r.status === "missed" ? (
          <button type="button" className="link" onClick={() => set.mutate("came")}>
            {t.trials.came}
          </button>
        ) : null}
        {r.status === "joined" && r.studentId ? (
          <Link className="link" to={`${base}/alunos/${r.studentId}`}>
            {t.trials.seeRecord}
          </Link>
        ) : (
          <button type="button" className="icon-btn" aria-label={`${t.trials.remove}: ${r.name}`} title={t.trials.remove} onClick={() => setRemoving(true)}>
            <Trash2 aria-hidden />
          </button>
        )}
      </span>
      <Confirm
        open={removing}
        title={t.trials.removeTitle(r.name)}
        text={t.trials.removeText}
        confirmLabel={t.trials.remove}
        busy={remove.isPending}
        onConfirm={() => remove.mutate(undefined, { onSettled: () => setRemoving(false) })}
        onClose={() => setRemoving(false)}
      />
    </li>
  );
}

function Requests({ a }: { a: Academy }) {
  const t = useT();
  const trials = useTrials(a.id);
  const today = useToday();
  return (
    <Loaded query={trials}>
      {(list) => {
        if (!list.length)
          return (
            <div className="state">
              <strong>{t.trials.empty}</strong>
              <p className="muted">{a.trialsOpen ? t.trials.emptyText : t.trials.emptyClosed}</p>
            </div>
          );
        // What still asks for something (confirm, say who came, make the record), the next class first.
        const open = list.filter((r) => r.status !== "missed" && r.status !== "joined").sort((x, y) => `${x.date} ${x.startTime}`.localeCompare(`${y.date} ${y.startTime}`));
        const done = list.filter((r) => r.status === "missed" || r.status === "joined");
        return (
          <>
            {open.length ? (
              <ul className="rows">
                {open.map((r) => (
                  <TrialRow key={r.id} a={a} r={r} today={today} />
                ))}
              </ul>
            ) : null}
            {done.length ? (
              <details open={!open.length}>
                <summary className="link">{t.trials.history(done.length)}</summary>
                <ul className="rows" style={{ marginTop: 12 }}>
                  {done.map((r) => (
                    <TrialRow key={r.id} a={a} r={r} today={today} />
                  ))}
                </ul>
              </details>
            ) : null}
            <small className="muted">{t.trials.kept(TRIAL_KEPT_DAYS)}</small>
          </>
        );
      }}
    </Loaded>
  );
}

export default function AcademyTrials() {
  const t = useT();
  const { id = "" } = useParams();
  const academy = useAcademy(id);
  return (
    <Loaded query={academy}>
      {(a) =>
        isStaff(a) ? (
          <Page wide title={t.trials.title} back={`/academia/${a.slug}`}>
            <div className="split">
              <div className="stack">
                <Requests a={a} />
              </div>
              <PublicPageCard a={a} />
            </div>
          </Page>
        ) : (
          <Navigate to={`/academia/${a.slug}`} replace />
        )
      }
    </Loaded>
  );
}
