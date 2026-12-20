import { msg } from "./i18n";

export function duration(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}min`;
  return m ? `${h}h ${m}min` : `${h}h`;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
/** Date formatter in the active language, cached per language and options. */
export function dateFmt(options: Intl.DateTimeFormatOptions) {
  const intl = msg().intl;
  const key = `${intl}|${JSON.stringify(options)}`;
  let f = formatters.get(key);
  if (!f) formatters.set(key, (f = new Intl.DateTimeFormat(intl, options)));
  return f;
}

/** "Hoje, 19:30", "Ontem, 07:00" or "qua., 08/10, 19:30". */
export function when(iso: string, now = new Date()) {
  const d = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  const time = dateFmt({ hour: "2-digit", minute: "2-digit" }).format(d);
  if (days === 0) return msg().format.today(time);
  if (days === 1) return msg().format.yesterday(time);
  return `${dateFmt({ weekday: "short", day: "2-digit", month: "2-digit" }).format(d)}, ${time}`;
}

export function whenLong(iso: string) {
  return dateFmt({ weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** Local date as YYYY-MM-DD. */
export function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Local time as HH:MM. */
export function hhmm(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** "março de 2026" / "March 2026" for a "YYYY-MM". */
export function monthYear(month: string) {
  return dateFmt({ month: "long", year: "numeric" }).format(new Date(`${month}-15T12:00:00`));
}

/** "dezembro" (or "dez") for a "YYYY-MM". */
export function monthName(month: string, style: "long" | "short" = "long") {
  return dateFmt({ month: style }).format(new Date(`${month}-15T12:00:00`)).replace(".", "");
}

/** "segunda-feira, 14 de dezembro" for a "YYYY-MM-DD". */
export function dayLong(date: string) {
  return dateFmt({ weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T12:00:00`));
}

/** "9 de janeiro de 2026" for a "YYYY-MM-DD": a day that may be years back. */
export function dayFull(date: string) {
  return dateFmt({ day: "numeric", month: "long", year: "numeric" }).format(new Date(`${date}T12:00:00`));
}

/** "10/03/26" for a "YYYY-MM-DD": short, for a table or the ends of a chart. */
export function dayShort(date: string) {
  return dateFmt({ day: "2-digit", month: "2-digit", year: "2-digit" }).format(new Date(`${date}T12:00:00`));
}

/** "78,4": a measure, with one decimal at most. */
export function decimal(n: number) {
  return new Intl.NumberFormat(msg().intl, { maximumFractionDigits: 1 }).format(n);
}

/** "Ana, Rui e Bia" / "Ana, Rui, and Bia". */
export function listOf(names: string[]) {
  return new Intl.ListFormat(msg().intl, { type: "conjunction" }).format(names);
}

/** "há 3 dias" / "3 days ago" (or "ontem", "hoje") for a date or an instant in the past. */
export function ago(iso: string, now = new Date()) {
  const days = Math.round((startOfDay(now) - startOfDay(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso))) / 86_400_000);
  return new Intl.RelativeTimeFormat(msg().intl, { numeric: "auto" }).format(-days, "day");
}

/** "35,00 €" for an amount in cents. */
export function money(cents: number) {
  return new Intl.NumberFormat(msg().intl, { style: "currency", currency: "EUR" }).format(cents / 100);
}

/** Money without cents, for a headline number ("1 235 €"); `compact` shortens it further for a chart's scale ("2 mil €"). */
export function moneyRound(cents: number, compact = false) {
  return new Intl.NumberFormat(msg().intl, { style: "currency", currency: "EUR", maximumFractionDigits: 0, notation: compact ? "compact" : "standard" }).format(cents / 100);
}

/** "35", "35,5" or "35.50" as cents; null when it is not an amount. */
export function toCents(text: string) {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/** Monday (1) to Sunday (7), as the timetable counts the days. */
export function isoWeekday(d: Date) {
  return d.getDay() || 7;
}

/** A "YYYY-MM-DD" moved by a number of days. */
export function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return ymd(d);
}

/** The latest date, today included, that fell on a weekday (1 = Monday): the class a coach most likely means. */
export function lastWeekday(weekday: number, now = new Date()) {
  return addDays(ymd(now), -((isoWeekday(now) - weekday + 7) % 7));
}

