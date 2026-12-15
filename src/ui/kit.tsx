// The small set of building blocks every screen uses. Looks live in app.css; these carry the behaviour
// and the accessibility (labels, roles, focus) so screens do not repeat it.
import type { UseQueryResult } from "@tanstack/react-query";
import { ArrowLeft, LoaderCircle, Minus, Plus, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";

import { errorText } from "@/lib/api";
import { initials } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Belt } from "@/shared/domain";

type ButtonKind = "primary" | "ghost" | "quiet" | "danger";

export function Button({
  kind = "primary",
  icon: Icon,
  busy,
  block,
  small,
  big,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: ButtonKind;
  icon?: LucideIcon;
  busy?: boolean;
  block?: boolean;
  small?: boolean;
  big?: boolean;
}) {
  return (
    <button type="button" {...rest} className={`btn btn-${kind}${block ? " btn-block" : ""}${small ? " btn-small" : ""}${big ? " btn-big" : ""}`} disabled={busy || rest.disabled} aria-busy={busy || undefined}>
      {busy ? <LoaderCircle className="spin" aria-hidden /> : Icon ? <Icon aria-hidden /> : null}
      {children}
    </button>
  );
}

/** Names the browser tab after the screen. */
export function useTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Rolar`;
  }, [title]);
}

/** A screen: its title (also the browser tab's), an optional way back and an action on the right. `wide` is for screens made of lists and columns, which take the whole width a tablet gives; the others stay a readable column. */
export function Page({ title, back, action, wide, children }: { title: string; back?: string; action?: ReactNode; wide?: boolean; children: ReactNode }) {
  const t = useT();
  useTitle(title);
  return (
    <div className={wide ? "page page-wide" : "page"}>
      <header className="page-head">
        {back ? (
          <Link to={back} className="icon-btn" aria-label={t.common.back}>
            <ArrowLeft aria-hidden />
          </Link>
        ) : null}
        <h1>{title}</h1>
        {action}
      </header>
      {children}
    </div>
  );
}

export function Spinner() {
  const t = useT();
  return (
    <div className="state" role="status">
      <LoaderCircle className="spin" aria-hidden />
      <span className="sr-only">{t.app.loading}</span>
    </div>
  );
}

export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  return (
    <div className="state" role="alert">
      <strong>{t.app.loadFailed}</strong>
      <p className="muted">{errorText(error)}</p>
      <Button kind="ghost" onClick={retry}>
        {t.app.retry}
      </Button>
    </div>
  );
}

/** Renders a query's data; until there is any, a spinner or the error with a way to try again. */
export function Loaded<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  return query.isError ? <Failed error={query.error} retry={() => void query.refetch()} /> : <Spinner />;
}

export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {error ? <small className="field-error">{error}</small> : hint ? <small>{hint}</small> : null}
    </label>
  );
}

/** Pick one of a few options: radio buttons that look like pills. */
export function Chips<T extends string | number>({ label, hideLabel, value, options, onChange }: { label: string; hideLabel?: boolean; value: T; options: readonly { value: T; label: ReactNode }[]; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <fieldset className="chips">
      <legend className={hideLabel ? "sr-only" : "field-label"}>{label}</legend>
      <div className="chips-row">
        {options.map((o) => (
          <label key={o.value} className="chip">
            <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A number with − and + around it; it can also be typed. */
export function Stepper({ label, value, onChange, min = 0, max, step = 1 }: { label: string; value: number; onChange: (value: number) => void; min?: number; max: number; step?: number }) {
  const t = useT();
  const id = useId();
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <div className="field">
      <span className="field-label" id={id}>
        {label}
      </span>
      <div className="stepper">
        <button type="button" aria-label={t.kit.decrease(label)} disabled={value <= min} onClick={() => onChange(clamp(value - step))}>
          <Minus aria-hidden />
        </button>
        <input
          aria-labelledby={id}
          inputMode="numeric"
          value={value}
          onFocus={(e) => e.target.select()}
          // While typing only the top is enforced, so "9" can become "90"; the bottom is enforced on leaving.
          onChange={(e) => onChange(Math.min(max, Number(e.target.value.replace(/\D/g, ""))))}
          onBlur={() => onChange(clamp(value))}
        />
        <button type="button" aria-label={t.kit.increase(label)} disabled={value >= max} onClick={() => onChange(clamp(value + step))}>
          <Plus aria-hidden />
        </button>
      </div>
    </div>
  );
}

const BELT_COLOR: Record<string, string> = {
  grey: "#9ca3af",
  yellow: "#facc15",
  orange: "#f97316",
  green: "#16a34a",
  white: "#f5f5f4",
  blue: "#2563eb",
  purple: "#7c3aed",
  brown: "#8b4513",
  black: "#17171a",
};

/** The belt drawn as a belt: its colour (kids belts have a white or black centre line), the tip and the stripes on it. */
export function BeltBar({ belt, stripes }: { belt: Belt; stripes: number }) {
  const t = useT();
  const [base, centre] = belt.split("_");
  const style = {
    "--belt": BELT_COLOR[base],
    "--belt-centre": BELT_COLOR[centre ?? base],
    "--belt-tip": base === "black" ? "#c81e1e" : "#17171a",
  } as CSSProperties;
  return (
    <span className="belt" role="img" aria-label={t.kit.belt(t.belt[belt], stripes)} style={style}>
      <span className="belt-tip">
        {Array.from({ length: stripes }, (_, i) => (
          <i key={i} />
        ))}
      </span>
    </span>
  );
}

export function Avatar({ name, url, size = 40 }: { name: string; url: string | null; size?: number }) {
  const t = useT();
  return url ? (
    <img className="avatar" src={url} width={size} height={size} alt={t.kit.photoOf(name)} />
  ) : (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4 }} aria-hidden>
      {initials(name)}
    </span>
  );
}

/** A person in a list: photo (students have none: their initials), name, belt, a line about them, and (as children) what can be done with them. */
export function PersonRow({
  person,
  meta,
  children,
}: {
  person: {
    name: string;
    avatarUrl?: string | null;
    belt?: Belt;
    stripes?: number;
  };
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="row row-person">
      <Avatar name={person.name} url={person.avatarUrl ?? null} />
      <span className="row-body">
        <span className="row-title">{person.name}</span>
        {meta ? <span className="row-meta">{meta}</span> : null}
        {person.belt ? <BeltBar belt={person.belt} stripes={person.stripes ?? 0} /> : null}
      </span>
      {children ? <span className="row-actions">{children}</span> : null}
    </li>
  );
}

/** "Are you sure?" as a native modal dialog: focus is trapped and Esc closes it without any code here. `children` go between the text and the buttons, for a dialog that asks for something first. */
export function Confirm({
  open,
  title,
  text,
  confirmLabel,
  closeLabel,
  kind = "danger",
  busy,
  disabled,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  text: string;
  confirmLabel: string;
  /** For when the action itself is a cancellation, and "Cancel" would read as it. */
  closeLabel?: string;
  kind?: ButtonKind;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose}>
      <h2>{title}</h2>
      <p className="muted">{text}</p>
      {children}
      <div className="dialog-actions">
        <Button kind="ghost" onClick={onClose}>
          {closeLabel ?? t.common.cancel}
        </Button>
        <Button kind={kind} busy={busy} disabled={disabled} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
