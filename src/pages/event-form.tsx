// A new event on the academy's calendar, or changes to one. Publishing it tells every member.
import { useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";

import { useEvent, type AcademyEvent } from "@/lib/academy";
import { api, errorText } from "@/lib/api";
import { hhmm, ymd } from "@/lib/format";
import { check, useT } from "@/lib/i18n";
import { useSave } from "@/lib/queries";
import { EVENT_KINDS, eventInput, type EventKind } from "@/shared/domain";
import { Button, Chips, Field, Loaded, Page } from "@/ui/kit";

type Draft = Record<"title" | "date" | "time" | "endDate" | "endTime" | "location" | "url" | "signupUntil" | "description", string> & { kind: EventKind };

/** A date and a time on this device's clock as the instant the API stores; undefined when they are not a date. */
function instant(date: string, time: string) {
  const d = new Date(`${date}T${time || "00:00"}`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function Form({ id, event }: { id: string; event?: AcademyEvent }) {
  const t = useT();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const start = event ? new Date(event.startsAt) : null;
  const end = event?.endsAt ? new Date(event.endsAt) : null;
  const [d, setD] = useState<Draft>({
    kind: event?.kind ?? "competition",
    title: event?.title ?? "",
    date: start ? ymd(start) : (params.get("dia") ?? ""),
    time: start ? hhmm(start) : "10:00",
    endDate: end ? ymd(end) : "",
    endTime: end ? hhmm(end) : "",
    location: event?.location ?? "",
    url: event?.url ?? "",
    signupUntil: event?.signupUntil ?? "",
    description: event?.description ?? "",
  });
  const [problem, setProblem] = useState<string | null>(null);
  const save = useSave((input: object) => api<{ id: string }>(`/academies/${id}/events${event ? `/${event.id}` : ""}`, { method: event ? "PUT" : "POST", json: input }));
  const competition = d.kind === "competition";

  const set = (patch: Partial<Draft>) => {
    setD((old) => ({ ...old, ...patch }));
    setProblem(null);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const startsAt = instant(d.date, d.time);
    const endsAt = d.endDate ? instant(d.endDate, d.endTime || d.time) : undefined;
    if (!startsAt) return setProblem(t.eventForm.invalidStart);
    if (d.endDate && !endsAt) return setProblem(t.eventForm.invalidEnd);
    const { input, problem } = check(eventInput, { kind: d.kind, title: d.title, description: d.description, startsAt, endsAt, location: d.location, url: d.url, signupUntil: d.signupUntil }, t);
    setProblem(problem);
    if (input) save.mutate(input, { onSuccess: (saved) => navigate(`/academia/${id}/eventos/${saved.id}`, { replace: true }) });
  };

  return (
    <form className="form" onSubmit={submit}>
      <Chips label={t.eventForm.kind} value={d.kind} options={EVENT_KINDS.map((value) => ({ value, label: t.eventKind[value] }))} onChange={(kind) => set({ kind })} />
      <Field label={t.log.title}>
        <input className="input" placeholder={competition ? t.eventForm.titleCompetition : t.eventForm.titleOther} maxLength={100} value={d.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <div className="cols-2">
        <Field label={t.eventForm.date}>
          <input className="input" type="date" required value={d.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        <Field label={t.eventForm.time}>
          <input className="input" type="time" value={d.time} onChange={(e) => set({ time: e.target.value })} />
        </Field>
      </div>
      <div className="cols-2">
        <Field label={t.eventForm.endDate}>
          <input className="input" type="date" min={d.date} value={d.endDate} onChange={(e) => set({ endDate: e.target.value })} />
        </Field>
        <Field label={t.eventForm.endTime}>
          <input className="input" type="time" value={d.endTime} onChange={(e) => set({ endTime: e.target.value })} />
        </Field>
      </div>
      <Field label={t.academy.location}>
        <input className="input" placeholder={competition ? t.eventForm.locationCompetition : t.eventForm.locationOther} maxLength={200} value={d.location} onChange={(e) => set({ location: e.target.value })} />
      </Field>
      <Field label={competition ? t.eventForm.linkCompetition : t.eventForm.link} hint={competition ? t.eventForm.linkHint : undefined}>
        <input className="input" type="url" placeholder="https://" value={d.url} onChange={(e) => set({ url: e.target.value })} />
      </Field>
      <Field label={competition ? t.eventForm.signupCompetition : t.eventForm.signupOther} hint={t.eventForm.signupHint}>
        <input className="input" type="date" max={d.date || undefined} value={d.signupUntil} onChange={(e) => set({ signupUntil: e.target.value })} />
      </Field>
      <Field label={t.eventForm.description}>
        <textarea className="input" placeholder={competition ? t.eventForm.descriptionCompetition : t.eventForm.descriptionOther} maxLength={3000} value={d.description} onChange={(e) => set({ description: e.target.value })} />
      </Field>
      {problem || save.error ? (
        <p className="form-error" role="alert">
          {problem ?? errorText(save.error)}
        </p>
      ) : null}
      <Button type="submit" block busy={save.isPending}>
        {event ? t.eventForm.saveChanges : t.eventForm.publish}
      </Button>
    </form>
  );
}

export default function EventForm() {
  const t = useT();
  const { id = "", eventId } = useParams();
  const event = useEvent(id, eventId);
  if (!eventId)
    return (
      <Page title={t.academyCards.newEvent} back={`/academia/${id}/calendario`}>
        <Form id={id} />
      </Page>
    );
  return (
    <Page title={t.eventForm.editTitle} back={`/academia/${id}/eventos/${eventId}`}>
      <Loaded query={event}>{(e) => <Form key={e.id} id={id} event={e} />}</Loaded>
    </Page>
  );
}
