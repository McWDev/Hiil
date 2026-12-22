"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { SignInDay } from "@/src/modules/identity/dashboard-stats";

/**
 * Stacked column chart: successful vs failed sign-ins per day.
 * Follows the dataviz method: validated categorical slots 1–2 (blue, orange),
 * <=24px columns, 4px rounded data-end, 2px surface gap between segments,
 * hairline solid grid, legend for 2 series, per-column hover/focus tooltip,
 * and a table-view twin (relief for orange's sub-3:1 contrast).
 */

const SERIES = [
  { key: "succeeded", label: "Successful", color: "var(--series-1)" },
  { key: "failed", label: "Failed", color: "var(--series-2)" },
] as const;

const PLOT_H = 180;
const AXIS_H = 28;
const LEFT = 32;
const TOP = 8;
const GAP = 2;
const RADIUS = 4;

function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / 4;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? pow * 10;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top; v += Math.max(1, step)) ticks.push(v);
  return ticks;
}

const fmtDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Path for a column segment: rounded top corners only when it is the data-end. */
function segmentPath(x: number, y: number, w: number, h: number, roundTop: boolean) {
  const r = roundTop ? Math.min(RADIUS, h, w / 2) : 0;
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export function SignInChart({ data, scopeLabel }: { data: SignInDay[]; scopeLabel: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.floor(entry!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const totals = data.map((d) => d.succeeded + d.failed);
  const ticks = niceTicks(Math.max(...totals, 0));
  const yMax = ticks[ticks.length - 1]!;
  const plotW = width - LEFT;
  const slot = plotW / data.length;
  const barW = Math.min(24, Math.max(6, slot * 0.55));
  const y = (v: number) => TOP + PLOT_H - (v / yMax) * PLOT_H;
  const labelEvery = slot >= 44 ? 1 : slot >= 24 ? 2 : 3;
  const isEmpty = totals.every((t) => t === 0);
  const sumOk = data.reduce((s, d) => s + d.succeeded, 0);
  const sumFailed = data.reduce((s, d) => s + d.failed, 0);

  const activeDay = active !== null ? data[active] : null;
  const tooltipLeft = active !== null ? Math.min(Math.max(LEFT + slot * active + slot / 2, 80), width - 80) : 0;

  return (
    <figure
      className="m-0"
      style={
        {
          "--series-1": "#257de0",
          "--series-2": "#f47230",
          "--grid": "#e7e7e7",
          "--axis": "#c2c2c2",
          "--surface": "#ffffff",
        } as React.CSSProperties
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <figcaption>
          <h2 className="font-semibold text-slate-900">Sign-in activity</h2>
          <p className="text-sm text-slate-500">
            Last {data.length} days · {scopeLabel} · {sumOk} successful, {sumFailed} failed
          </p>
        </figcaption>
        <div className="flex items-center gap-4">
          <ul className="flex items-center gap-4 text-xs text-slate-600" aria-label="Legend">
            {SERIES.map((s) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
                {s.label}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setShowTable((v) => !v)}
            aria-pressed={showTable}
            className="rounded-lg px-2 py-1 text-xs font-medium text-sky-800 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-600"
          >
            {showTable ? "Show chart" : "Show table"}
          </button>
        </div>
      </div>

      <div ref={wrapRef} className="relative mt-4">
        {showTable ? (
          <div className="max-h-[208px] overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white text-left text-xs text-slate-500">
                <tr>
                  <th className="py-1.5 font-medium">Date (UTC)</th>
                  <th className="py-1.5 text-right font-medium">Successful</th>
                  <th className="py-1.5 text-right font-medium">Failed</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {data.map((d) => (
                  <tr key={d.date} className="border-t border-slate-100">
                    <td className="py-1.5 text-slate-700">{fmtDay(d.date)}</td>
                    <td className="py-1.5 text-right text-slate-900">{d.succeeded}</td>
                    <td className="py-1.5 text-right text-slate-900">{d.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <>
            <svg
              width={width}
              height={TOP + PLOT_H + AXIS_H}
              role="img"
              aria-label={`Sign-ins per day over the last ${data.length} days: ${sumOk} successful and ${sumFailed} failed. Use Tab to read each day, or Show table.`}
              className="block overflow-visible"
              onPointerLeave={() => setActive(null)}
            >
              {/* Gridlines + y ticks (hairline, solid, recessive) */}
              {ticks.map((t) => (
                <g key={t}>
                  <line
                    x1={LEFT}
                    x2={width}
                    y1={y(t)}
                    y2={y(t)}
                    stroke={t === 0 ? "var(--axis)" : "var(--grid)"}
                    strokeWidth={1}
                    shapeRendering="crispEdges"
                  />
                  <text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-[11px] tabular-nums">
                    {t.toLocaleString("en-GB")}
                  </text>
                </g>
              ))}

              {data.map((d, i) => {
                const cx = LEFT + slot * i + slot / 2;
                const x = cx - barW / 2;
                const okH = (d.succeeded / yMax) * PLOT_H;
                const failH = (d.failed / yMax) * PLOT_H;
                const baseY = TOP + PLOT_H;
                const okTop = baseY - okH;
                const gap = okH > 0 && failH > 0 ? GAP : 0;
                const failTop = okTop - gap - failH;
                return (
                  <g
                    key={d.date}
                    tabIndex={0}
                    role="img"
                    aria-label={`${fmtDay(d.date)}: ${d.succeeded} successful, ${d.failed} failed`}
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    className="outline-none"
                  >
                    {/* Hit target: the whole slot, bigger than the mark */}
                    <rect
                      x={LEFT + slot * i}
                      y={TOP}
                      width={slot}
                      height={PLOT_H}
                      fill={active === i ? "#f1f5f9" : "transparent"}
                    />
                    {okH > 0 && (
                      <path d={segmentPath(x, okTop, barW, okH, failH === 0)} fill="var(--series-1)" />
                    )}
                    {failH > 0 && (
                      <path d={segmentPath(x, failTop, barW, failH, true)} fill="var(--series-2)" />
                    )}
                    {i % labelEvery === (data.length - 1) % labelEvery && (
                      <text x={cx} y={baseY + 18} textAnchor="middle" className="fill-slate-500 text-[11px]">
                        {i === data.length - 1 ? "Today" : fmtDay(d.date)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {isEmpty && (
              <p className="pointer-events-none absolute inset-x-0 top-[72px] text-center text-sm text-slate-500">
                No sign-ins in this period yet.
              </p>
            )}

            {activeDay && (
              <div
                role="status"
                className="pointer-events-none absolute top-0 z-10 w-40 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg shadow-slate-900/5"
                style={{ left: tooltipLeft }}
              >
                <p className="mb-1.5 text-slate-500">{fmtDay(activeDay.date)}</p>
                {SERIES.map((s) => (
                  <p key={s.key} className="flex items-center gap-2">
                    <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
                    <span className="font-semibold text-slate-900 tabular-nums">{activeDay[s.key]}</span>
                    <span className="text-slate-500">{s.label.toLowerCase()}</span>
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </figure>
  );
}
