"use client";

import { useId, useState } from "react";
import { fmt, niceTicks, shortDay, useSize } from "./chartKit";

/**
 * A daily or weekly series chart: one or two lines on ONE y-axis, sharing a unit.
 *
 * Built for "reported against resolved", which is an emphasis chart rather
 * than a categorical one: the resolved line is the point and wears the
 * resolved status colour; new issues are the context it is read against, in
 * the validated context gray. Both are issues per day, so one axis is honest
 * -- a second axis is never offered.
 *
 * Interaction, per the dataviz rules: a crosshair snaps to the nearest day and
 * one tooltip lists every series there; the same readout follows keyboard
 * focus (arrow keys) so nothing is pointer-only; and every value is also in
 * the table view beneath, so the tooltip enhances and never gates.
 */
export interface TrendSeries<K extends string> {
  key: K;
  label: string;
  /** A CSS colour, normally a token: var(--st-resolved). */
  color: string;
  lineStyle?: "solid" | "dashed";
}

export interface TrendChartProps<K extends string> {
  /** Accessible name and the table's caption. */
  title: string;
  series: TrendSeries<K>[];
  /** `partial` marks a week that is not complete. It is drawn as a hollow point off the line. */
  rows: ({ day: string; end?: string; partial?: string | false } & Record<K, number>)[];
  height?: number;
  unit?: "day" | "week";
  /** Take the height from the stylesheet instead of `height`. */
  fill?: boolean;
  /** Said in place of the chart when a line would mislead. The table stays. */
  tooLittle?: string;
}

// Right padding holds the end labels ("12 new issues"). At 72px the longest
// was clipped mid-word, which the browser walk's screenshot showed.
const PAD = { top: 28, right: 128, bottom: 28, left: 36 };

function SeriesKey({ series }: { series: TrendSeries<string> }) {
  return <svg width="32" height="10" aria-hidden="true" className="shrink-0">
    <line x1="1" x2="31" y1="5" y2="5" stroke={series.color} strokeWidth="2.5"
      strokeDasharray={series.lineStyle === "dashed" ? "8 5" : undefined} />
  </svg>;
}

export function TrendChart<K extends string>({ title, series, rows, height: fixedHeight = 220, unit = "day", fill = false, tooLittle }: TrendChartProps<K>) {
  const [ref, size] = useSize<HTMLDivElement>();
  const { width } = size;
  const height = fill ? size.height : fixedHeight;
  const weeks = unit === "week";
  const [hover, setHover] = useState<number | null>(null);
  const tableId = useId();

  const compact = width < 480;
  const rightPad = compact || weeks ? 28 : PAD.right;
  const plotW = Math.max(0, width - PAD.left - rightPad);
  const plotH = Math.max(0, height - PAD.top - PAD.bottom);
  const max = Math.max(1, ...rows.flatMap((r) => series.map((s) => r[s.key])));
  // Complaint counts are whole numbers, including on quiet days with a max of one.
  const ticks = niceTicks(max).filter(Number.isInteger);
  const top = ticks[ticks.length - 1];
  const x = (i: number) => PAD.left + (rows.length <= 1 ? plotW / 2 : (i / (rows.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;

  // Six date labels at most, evenly spaced, always including the last day.
  const every = Math.max(1, Math.ceil(rows.length / (compact ? 3 : 6)));
  const xLabels = rows.map((r, i) => ({ i, day: r.day })).filter(({ i }) => (rows.length - 1 - i) % every === 0);

  // End labels only when the two ends are far enough apart to stay attached
  // to their lines. Nudging them apart would detach them; the legend and the
  // tooltip carry identity either way.
  const last = rows[rows.length - 1];
  const endYs = last ? series.map((s) => y(last[s.key])) : [];
  const endLabelsFit = !weeks && !compact && (endYs.length < 2 || Math.abs(endYs[0] - endYs[1]) >= 14);

  const onMove = (clientX: number, rect: DOMRect) => {
    if (rows.length === 0 || plotW <= 0) return;
    const rel = (clientX - rect.left - PAD.left) / plotW;
    setHover(Math.min(rows.length - 1, Math.max(0, Math.round(rel * (rows.length - 1)))));
  };

  const active = hover === null ? null : rows[hover];
  const period = (r: (typeof rows)[number]) => weeks && r.end ? `${shortDay(r.day)} – ${shortDay(r.end)}${r.partial ? ` (${r.partial})` : ""}` : shortDay(r.day);
  // Draw dashes above solid lines so equal counts still show both line styles.
  const drawSeries = [...series].sort((a, b) => Number(a.lineStyle === "dashed") - Number(b.lineStyle === "dashed"));

  return (
    <figure className="chart-figure m-0" data-fill={fill || undefined}>
      {tooLittle ? <p className="chart-too-little text-dense">{tooLittle}</p> : <>
      {rows.length > 0 && <figcaption className="mb-2 text-meta text-ink-muted">
        {weeks
          ? "Weekly totals, Monday to Sunday. A hollow point is a week that is not complete, so it is not joined to the line."
          : `${shortDay(rows[0].day)} – ${shortDay(rows[rows.length - 1].day)} · Daily counts`}
      </figcaption>}
      {/* Legend: always present for two or more series, line keys to match the marks. */}
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-x-5 gap-y-1 list-none p-0 m-0 mb-2 text-meta text-ink-muted">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-2">
              <SeriesKey series={s} />
              {s.label}
            </li>
          ))}
        </ul>
      )}

      <div ref={ref} className="chart-plot relative" style={fill ? undefined : { height }}>
        {width > 0 && height > 0 && (
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={`${title}. ${series.map(s => `${s.label}: ${s.lineStyle === "dashed" ? "dashed" : "solid"} line`).join(". ")}. Use the left and right arrow keys to read each ${unit}.`}
            aria-describedby={tableId}
            tabIndex={0}
            className="chart-svg block outline-none focus-visible:ring-2 focus-visible:ring-ink"
            style={{ borderRadius: "var(--radius)" }}
            onPointerMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerDown={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
            onPointerLeave={(e) => { if (e.pointerType !== "touch") setHover(null); }}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              if (rows.length === 0) return;
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const step = e.key === "ArrowRight" ? 1 : -1;
                setHover((h) => Math.min(rows.length - 1, Math.max(0, (h ?? rows.length - 1) + (h === null ? 0 : step))));
              }
            }}
          >
            <text x={PAD.left} y={12} className="text-meta" fill="var(--ink-muted)">Complaints per {unit}</text>
            {/* Recessive grid: solid hairlines, one step off the surface. */}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={PAD.left + plotW} y1={y(t)} y2={y(t)} stroke="var(--rule)" strokeWidth={1} />
                <text x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="text-meta tabular-nums" fill="var(--ink-muted)">
                  {fmt(t)}
                </text>
              </g>
            ))}
            {xLabels.map(({ i, day }) => (
              <text key={day} x={rows[i].partial ? x(i) + 20 : x(i)} y={height - 8} textAnchor={rows[i].partial ? "end" : "middle"} className="text-meta" fill="var(--ink-muted)">
                {rows[i].partial === "so far" ? "This week so far" : shortDay(day)}
              </text>
            ))}

            {drawSeries.map((s) => (
              <polyline
                key={s.key}
                fill="none"
                stroke={s.color}
                strokeWidth={2.5}
                strokeDasharray={s.lineStyle === "dashed" ? "8 5" : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={rows.flatMap((r, i) => (r.partial ? [] : [`${x(i)},${y(r[s.key])}`])).join(" ")}
              />
            ))}

            {/* End markers with a surface ring, and end labels when they fit. */}
            {rows.map((r, i) => r.partial && series.map(s => (
              <circle key={`${r.day}-${s.key}`} cx={x(i)} cy={y(r[s.key])} r={5} fill="var(--surface-raised)" stroke={s.color} strokeWidth={2} />
            )))}
            {last && !last.partial &&
              series.map((s, n) => (
                <g key={s.key}>
                  <circle cx={x(rows.length - 1)} cy={endYs[n]} r={4} fill={s.color} stroke="var(--surface-raised)" strokeWidth={2} />
                  {endLabelsFit && (
                    <text x={x(rows.length - 1) + 10} y={endYs[n]} dy="0.32em" className="text-meta" fill="var(--ink)">
                      {fmt(last[s.key])} {s.label.toLowerCase()}
                    </text>
                  )}
                </g>
              ))}

            {active && hover !== null && (
              <g pointerEvents="none">
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + plotH} stroke="var(--ink-muted)" strokeWidth={1} />
                {series.map((s) => (
                  <circle key={s.key} cx={x(hover)} cy={y(active[s.key])} r={4} fill={s.color} stroke="var(--surface-raised)" strokeWidth={2} />
                ))}
              </g>
            )}
          </svg>
        )}

        {active && hover !== null && (
          <div
            role="status"
            className="absolute pointer-events-none bg-surface-raised border border-rule px-3 py-2 text-meta shadow-sm"
            style={{
              top: PAD.top,
              left: Math.min(Math.max(0, x(hover) + 12), Math.max(0, width - 210)),
              borderRadius: "var(--radius)",
              width: Math.min(210, width),
            }}
          >
            <div className="text-ink-muted">{period(active)}</div>
            {series.map((s) => (
              <div key={s.key} className="flex items-center gap-2 mt-1">
                <SeriesKey series={s} />
                <strong className="text-ink tabular-nums">{fmt(active[s.key])}</strong>
                <span className="text-ink-muted">{s.label.toLowerCase()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      </>}

      <details id={tableId} className="chart-table mt-2">
        <summary className="text-meta text-ink-muted cursor-pointer">Show as a table</summary>
        <div className="chart-table-scroll mt-2 overflow-x-auto" tabIndex={0} role="region" aria-label={`${title} data table`}>
          <table className="w-full text-dense border-collapse">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b border-rule text-meta text-ink-muted">
                <th scope="col" className="text-left font-medium py-1 pr-4">{weeks ? "Week" : "Day"}</th>
                {series.map((s) => (
                  <th key={s.key} scope="col" className="text-right font-medium py-1 pl-4">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.day} className="border-b border-rule">
                  <th scope="row" className="text-left font-normal py-1 pr-4">{period(r)}</th>
                  {series.map((s) => (
                    <td key={s.key} className="text-right py-1 pl-4 tabular-nums">{fmt(r[s.key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
