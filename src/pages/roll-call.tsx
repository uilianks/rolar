// The roll call of one class on one date: tick who came, note what was taught, save.
import { ChevronLeft, ChevronRight, TabletSmartphone } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import { isOwner, useAcademy, useBilling, useRollCall, useTrials, type RollCall } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { addDays, dayLong } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { useToday } from "@/lib/today";
import { Avatar, BeltBar, Button, Confirm, Field, Loaded, Page } from "@/ui/kit";
import { PinDialog } from "@/ui/pin-dialog";

/**
 * Visitors who asked for a trial in this class on this date. A tick says they came; it is saved at once,
 * apart from the students' ticks (which wait for "save") and from the attendance count.
 */
function Visitors({ id, classId, date }: { id: string; classId: string; date: string }) {
  const t = useT();
  const here = useTrials(id).data?.filter((r) => r.classId === classId && r.date === date && r.status !== "joined") ?? [];
  const set = useSave(({ trialId, came }: { trialId: string; came: boolean }) => api(`/academies/${id}/trials/${trialId}`, { method: "PATCH", json: { status: came ? "came" : "confirmed" } }));
  if (!here.length) return null;
  return (
    <section className="card" aria-labelledby="visitors-title">
      <h2 id="visitors-title">{t.trials.onRoll}</h2>
      <p className="muted">{t.trials.onRollHint}</p>
      <ul className="checklist">
        {here.map((r) => (
          <li key={r.id}>
            <label>
              <Avatar name={r.name} url={null} />
              <span className="row-body">
                <span className="row-title">{r.name}</span>
                <span className="row-meta">{t.trials.status[r.status]}</span>
              </span>
              <input type="checkbox" checked={r.status === "came"} disabled={set.isPending} onChange={(e) => set.mutate({ trialId: r.id, came: e.target.checked })} />
            </label>
          </li>
        ))}
      </ul>
      {set.error ? (
        <p className="form-error" role="alert">
          {errorText(set.error)}
        </p>
      ) : null}
    </section>
  );
}

function Sheet({ id, call }: { id: string; call: RollCall }) {
  const t = useT();
  const { date, students } = call;
  const base = `/academia/${id}`;
  const classPath = `/academies/${id}/classes/${call.class.id}`;
  const navigate = useNavigate();
  // The sheet keeps in step with the server while it is open: students confirm their names at the tablet,
  // another coach saves. `synced` is who the server had the last time these ticks were put in step with it.
  const server = students.filter((s) => s.present).map((s) => s.id);
  const [synced, setSynced] = useState(server);
  const [present, setPresent] = useState(() => new Set(server));
  if (server.length !== synced.length || server.some((id) => !synced.includes(id))) {
    // Their changes go on the sheet; the ticks made here and not saved yet stay as they are.
    setSynced(server);
    setPresent(new Set([...[...present].filter((id) => !synced.includes(id) || server.includes(id)), ...server.filter((id) => !synced.includes(id))]));
  }
  const [topic, setTopic] = useState(call.topic ?? "");
  // The owner sees who has a fee late as they tick the names; a coach's sheet carries no word of it.
  const academy = useAcademy(id).data;
  const fees = useBilling(id, !!academy && isOwner(academy)).data?.students;
  const [q, setQ] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [handingOver, setHandingOver] = useState(false);
  // Only the names un-ticked here come off: one that reached the server since, and not this sheet yet, stays.
  const send = () => api(`${classPath}/attendance`, { method: "PUT", json: { date, studentIds: [...present], untickedIds: synced.filter((id) => !present.has(id)), topic } });
  const save = useSave(send);
  const handOver = useSave(async (pin: string) => {
    // The ticks made before handing the device over are kept.
    await send();
    await api(`${classPath}/kiosk`, { json: { date, pin } });
    void navigate("/chamada");
  });
  const setCancelled = useSave((cancelled: boolean) =>
    api(`${classPath}/occurrences/${date}`, {
      method: "PUT",
      json: { cancelled },
    }),
  );

  const change = (ids: Iterable<string>) => {
    setPresent(new Set(ids));
    save.reset();
  };
  const toggle = (id: string) => change(present.has(id) ? [...present].filter((p) => p !== id) : [...present, id]);
  const shown = students.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()));
  const nextWeek = addDays(date, 7);
  const today = useToday();

  return (
    <Page wide title={t.calendar.rollCallOf(call.class.title)} back={base}>
      <div className="between">
        <Link to={`${base}/chamada/${call.class.id}/${addDays(date, -7)}`} className="icon-btn" aria-label={t.rollCall.prevWeek} style={{ margin: 0 }}>
          <ChevronLeft aria-hidden />
        </Link>
        <strong>
          {dayLong(date)} · {call.class.startTime}
        </strong>
        {/* The API takes no roll call for a class that has not happened yet. */}
        {nextWeek <= today ? (
          <Link to={`${base}/chamada/${call.class.id}/${nextWeek}`} className="icon-btn" aria-label={t.rollCall.nextWeek} style={{ margin: 0 }}>
            <ChevronRight aria-hidden />
          </Link>
        ) : (
          <span style={{ width: 44 }} />
        )}
      </div>

      {setCancelled.error ? (
        <p className="form-error" role="alert">
          {errorText(setCancelled.error)}
        </p>
      ) : null}
      {call.cancelled ? (
        <div className="notice" role="status">
          <strong>{t.calendar.classCancelled}</strong>
          {call.note ? <p className="pre">{call.note}</p> : null}
          <Button kind="ghost" small busy={setCancelled.isPending} onClick={() => setCancelled.mutate(false)}>
            {t.calendar.reactivate}
          </Button>
        </div>
      ) : (
        <>
          {/* For the class of today: the students take this roll call themselves, on this device. On another day the card stays, to say why there is no button. */}
          <section className="card hand-over">
            <div>
              <h2>{t.kiosk.handOverTitle}</h2>
              <p className="muted">{date === today ? t.kiosk.handOverText : t.kiosk.onlyToday}</p>
            </div>
            {date === today ? (
              <Button kind="ghost" icon={TabletSmartphone} onClick={() => setHandingOver(true)}>
                {t.kiosk.handOver}
              </Button>
            ) : null}
          </section>

          <Field label={t.rollCall.topic} hint={t.rollCall.topicHint}>
            <input
              className="input"
              placeholder={t.rollCall.topicPlaceholder}
              maxLength={200}
              value={topic}
              onChange={(e) => {
                setTopic(e.target.value);
                save.reset();
              }}
            />
          </Field>

          <Visitors id={id} classId={call.class.id} date={date} />
          {students.length ? (
            <>
              <div className="toolbar">
                {students.length > 8 ? <input className="input" type="search" aria-label={t.rollCall.searchStudent} placeholder={t.rollCall.searchStudent} value={q} onChange={(e) => setQ(e.target.value)} /> : null}
                <span className="row-actions" style={{ gap: 18 }}>
                  <button type="button" className="link" onClick={() => change(students.map((s) => s.id))}>
                    {t.rollCall.markAll}
                  </button>
                  <button type="button" className="link" onClick={() => change([])}>
                    {t.rollCall.clear}
                  </button>
                </span>
              </div>
              <ul className="checklist">
                {shown.map((s) => (
                  <li key={s.id}>
                    <label>
                      <Avatar name={s.name} url={null} />
                      <span className="row-body">
                        <span className="row-title">{s.name}</span>
                        {fees?.some((m) => m.id === s.id && m.status === "late") ? <span className="row-meta">{t.billingStatus.late}</span> : null}
                        <BeltBar belt={s.belt} stripes={s.stripes} />
                      </span>
                      <input type="checkbox" checked={present.has(s.id)} onChange={() => toggle(s.id)} />
                    </label>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="muted">
              {t.rollCall.noStudents}{" "}
              <Link to={`${base}/alunos/novo`} className="link">
                {t.students.add}
              </Link>
            </p>
          )}

          {/* Always in sight while the list scrolls under it: how many are ticked, and the button that keeps it. */}
          <div className="save-bar">
            <div>
              {students.length ? <strong>{t.rollCall.presentCount(present.size, students.length)}</strong> : null}
              {save.error ? (
                <p className="form-error" role="alert">
                  {errorText(save.error)}
                </p>
              ) : save.isSuccess ? (
                <p className="muted" role="status">
                  {t.rollCall.saved}
                </p>
              ) : null}
            </div>
            <Button busy={save.isPending} onClick={() => save.mutate()}>
              {t.rollCall.save}
            </Button>
          </div>

          <Button kind="quiet" onClick={() => setCancelling(true)}>
            {t.calendar.cancelClass}
          </Button>
        </>
      )}
      <Confirm
        open={cancelling}
        title={t.calendar.cancelTitle(call.class.title)}
        text={t.calendar.cancelText}
        confirmLabel={t.calendar.cancelClass}
        closeLabel={t.common.back}
        busy={setCancelled.isPending}
        onConfirm={() => setCancelled.mutate(true, { onSettled: () => setCancelling(false) })}
        onClose={() => setCancelling(false)}
      />
      <PinDialog
        open={handingOver}
        title={t.kiosk.handOverDialogTitle}
        text={t.kiosk.handOverDialogText}
        confirmLabel={t.kiosk.handOverConfirm}
        busy={handOver.isPending}
        error={handOver.error}
        onConfirm={(pin) => handOver.mutate(pin)}
        onClose={() => {
          setHandingOver(false);
          handOver.reset();
        }}
      />
    </Page>
  );
}

export default function RollCallPage() {
  const { id = "", classId = "", date = "" } = useParams();
  const call = useRollCall(id, classId, date);
  // A new sheet per class and date: the ticks start from what is saved for that one.
  return <Loaded query={call}>{(c) => <Sheet key={`${c.class.id}/${c.date}`} id={id} call={c} />}</Loaded>;
}
