// Charts drawn with plain elements and CSS (app.css, "charts"): no library. Months are columns on one
// scale, and each column is a button: a finger, a mouse and a keyboard pick a month the same way, and
// the numbers of the month picked are written beside the chart instead of on every bar. A measure taken
// on loose days is a line instead, with a dot to pick for each day.

/** What a bar stands for; it picks the colour, which never changes with the values. */
export type Tone = "in" | "out" | "result" | "plain";

/** A round number at or above `n`: 1, 2 or 5 times a power of ten. */
function ceilNice(n: number) {
  if (n <= 0) return 0;
  const power = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 5, 10].map((k) => k * power).find((step) => step >= n) ?? n;
}

/** The colour key of a chart, with the picked column's values when given. */
export function Legend({ items }: { items: { name: string; tone: Tone; value?: string }[] }) {
  return (
    <ul className="legend">
      {items.map((item) => (
        <li key={item.name}>
          <i className={`bar-${item.tone}`} aria-hidden />
          {item.name}
          {item.value ? <b>{item.value}</b> : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * One group of bars per column, all on one scale that starts at zero; values below zero hang under the
 * line. `describe` says a column in words, for a screen reader and for the pointer's tooltip.
 */
export function Columns({
  label,
  labels,
  series,
  selected,
  onSelect,
  format,
  describe,
}: {
  label: string;
  labels: string[];
  series: { tone: Tone; values: number[] }[];
  selected: number;
  onSelect: (index: number) => void;
  format: (value: number) => string;
  describe: (index: number) => string;
}) {
  const all = series.flatMap((s) => s.values);
  const top = ceilNice(Math.max(0, ...all));
  const bottom = -ceilNice(Math.max(0, ...all.map((v) => -v)));
  const range = top - bottom || 1;
  const at = (value: number) => `${((value - bottom) / range) * 100}%`;
  // A line halfway only where it falls on a whole number: half a student is not a mark on a scale.
  const ticks = [...new Set([top, top / 2, 0, bottom / 2, bottom])].filter(Number.isInteger);
  return (
    <div className="chart" role="group" aria-label={label}>
      <div className="chart-lines" aria-hidden>
        {ticks.map((value) => (
          <i key={value} style={{ bottom: at(value) }}>
            <span>{format(value)}</span>
          </i>
        ))}
      </div>
      {labels.map((name, i) => (
        <button key={name} type="button" className="chart-col" aria-pressed={i === selected} aria-label={describe(i)} title={describe(i)} onClick={() => onSelect(i)}>
          <span className="chart-bars">
            {series.map((s, n) => (
              <span key={n}>
                <i className={`bar-${s.tone}${s.values[i] < 0 ? " is-down" : ""}`} style={{ bottom: at(Math.min(0, s.values[i])), height: `${(Math.abs(s.values[i]) / range) * 100}%` }} />
              </span>
            ))}
          </span>
          <span className="chart-label">{name}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * One measure over the days it was taken, oldest first. The scale fits the values (a weight that moves
 * 2 kg would be a flat line on a scale from zero) and the days keep their real distance. Each day is a
 * dot to pick; `describe` says it in words, for a screen reader and for the pointer's tooltip.
 */
export function Trend({
  label,
  points,
  selected,
  onSelect,
  format,
  describe,
  ends,
}: {
  label: string;
  points: { date: string; value: number }[];
  selected: number;
  onSelect: (index: number) => void;
  format: (value: number) => string;
  describe: (index: number) => string;
  ends: [string, string];
}) {
  const values = points.map((p) => p.value);
  const bottom = Math.floor(Math.min(...values) - 0.5);
  // An even range: the line halfway falls on a whole number.
  const top = Math.ceil(Math.max(...values) + 0.5) + ((Math.ceil(Math.max(...values) + 0.5) - bottom) % 2);
  const day = (date: string) => Date.parse(date) / 86_400_000;
  const days = day(points[points.length - 1].date) - day(points[0].date);
  const x = (i: number) => (days ? ((day(points[i].date) - day(points[0].date)) / days) * 100 : 50);
  const y = (value: number) => ((value - bottom) / (top - bottom)) * 100;
  return (
    <div className="trend" role="group" aria-label={label}>
      <div className="chart-lines" aria-hidden>
        {[top, (top + bottom) / 2, bottom].map((value) => (
          <i key={value} style={{ bottom: `${y(value)}%` }}>
            <span>{format(value)}</span>
          </i>
        ))}
      </div>
      <div className="trend-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={points.map((p, i) => `${x(i)},${100 - y(p.value)}`).join(" ")} />
        </svg>
        {points.map((p, i) => (
          <button key={i} type="button" className="trend-dot" style={{ left: `${x(i)}%`, bottom: `${y(p.value)}%` }} aria-pressed={i === selected} aria-label={describe(i)} title={describe(i)} onClick={() => onSelect(i)} />
        ))}
      </div>
      <div className="trend-ends" aria-hidden>
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
    </div>
  );
}
