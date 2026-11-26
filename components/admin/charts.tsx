"use client";

import { useState } from "react";
import { cx } from "@/components/ui/primitives";
import { formatMoney } from "@/lib/money";

/**
 * Admin charts (dataviz method): categorical slots --viz-1..4 in fixed order (validated for CVD
 * and contrast against the card surface in both themes, see globals.css), thin marks with 2px
 * surface gaps, a legend with every value (so identity is never colour alone), and a hover layer.
 */
const SLOTS = ["var(--viz-1)", "var(--viz-2)", "var(--viz-3)", "var(--viz-4)"] as const;

export interface DonutRow {
  label: string;
  value: number;
}

/** Donut ("pie") chart for up to 4 parts of a whole. Hover a slice or a legend row to read it. */
export function Donut({ rows, centerLabel }: { rows: DonutRow[]; centerLabel: string }) {
  const format = (n: number) => n.toLocaleString("en-US");
  const [active, setActive] = useState<number | null>(null);
  const shown = rows.slice(0, 4);
  const total = shown.reduce((n, r) => n + r.value, 0);
  const size = 160;
  const stroke = 22;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const gap = total > 0 && shown.filter((x) => x.value > 0).length > 1 ? 2 : 0; // 2px surface gap between slices
  let offset = 0;
  const pct = (v: number) => (total ? Math.round((v / total) * 100) : 0);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`${centerLabel}: ${shown.map((x) => `${x.label} ${x.value}`).join(", ")}`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-line)" strokeWidth={stroke} />
          {total > 0 &&
            shown.map((row, i) => {
              const len = (row.value / total) * c;
              const dash = Math.max(0, len - gap);
              const el =
                row.value > 0 ? (
                  <circle
                    key={row.label}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={SLOTS[i]}
                    strokeWidth={active === i ? stroke + 6 : stroke}
                    strokeDasharray={`${dash} ${c - dash}`}
                    strokeDashoffset={-offset}
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                    className="cursor-pointer transition-[stroke-width,opacity] duration-150"
                    opacity={active === null || active === i ? 1 : 0.35}
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                  >
                    <title>{`${row.label}: ${format(row.value)} (${pct(row.value)}%)`}</title>
                  </circle>
                ) : null;
              offset += len;
              return el;
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold text-ink">{format(active === null ? total : shown[active]!.value)}</span>
          <span className="max-w-[6.5rem] text-[11px] leading-tight text-muted">{active === null ? centerLabel : shown[active]!.label}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-1.5 text-sm">
        {shown.map((row, i) => (
          <li
            key={row.label}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            className={cx("flex items-center gap-2 rounded-lg px-2 py-1 transition-colors", active === i && "bg-canvas")}
          >
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: SLOTS[i] }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-ink">{row.label}</span>
            <span className="font-semibold tabular-nums text-ink">{format(row.value)}</span>
            <span className="w-10 text-right text-xs tabular-nums text-muted">{pct(row.value)}%</span>
          </li>
        ))}
        {total === 0 && <li className="px-2 text-xs text-muted">No data yet.</li>}
      </ul>
    </div>
  );
}

export interface MonthPoint {
  label: string;
  values: number[];
}

/** Stacked monthly bars (one axis, up to 4 series). Hover a month to read its numbers. */
export function StackedMonthBars({ series, months, currency }: { series: string[]; months: MonthPoint[]; currency?: string }) {
  const format = (n: number) => (currency ? formatMoney(n, currency) : n.toLocaleString("en-US"));
  const [active, setActive] = useState<number | null>(null);
  const totals = months.map((m) => m.values.reduce((a, b) => a + b, 0));
  const max = Math.max(1, ...totals);
  const H = 160;
  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" aria-label="Legend">
        {series.map((s, i) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SLOTS[i] }} aria-hidden="true" /> {s}
          </li>
        ))}
      </ul>
      <div className="relative">
        {/* Recessive guide lines */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 flex flex-col justify-between" style={{ height: H }}>
          {[0, 1, 2].map((g) => <span key={g} className="border-t border-dashed border-line" />)}
          <span className="border-t border-line" />
        </div>
        <ol className="relative flex items-end gap-2 sm:gap-3" style={{ height: H }}>
          {months.map((m, mi) => (
            <li
              key={m.label}
              className="group relative flex h-full flex-1 cursor-default flex-col justify-end"
              onMouseEnter={() => setActive(mi)}
              onMouseLeave={() => setActive(null)}
              aria-label={`${m.label}: ${series.map((s, i) => `${s} ${format(m.values[i] ?? 0)}`).join(", ")}`}
            >
              <div className={cx("mx-auto flex w-full max-w-12 flex-col-reverse gap-[2px] transition-opacity", active !== null && active !== mi && "opacity-40")}>
                {m.values.map((v, i) =>
                  v > 0 ? (
                    <span
                      key={series[i]}
                      className={cx("w-full", i === m.values.findLastIndex((x) => x > 0) && "rounded-t")}
                      style={{ height: Math.max(3, (v / max) * (H - 8)), background: SLOTS[i] }}
                    />
                  ) : null,
                )}
              </div>
              {active === mi && (
                <div className="absolute bottom-full left-1/2 z-10 mb-2 w-max -translate-x-1/2 rounded-lg border border-line bg-card px-3 py-2 text-xs shadow-lg">
                  <p className="mb-1 font-semibold text-ink">{m.label}</p>
                  {series.map((s, i) => (
                    <p key={s} className="flex items-center gap-1.5 text-muted">
                      <span className="h-2 w-2 rounded-sm" style={{ background: SLOTS[i] }} aria-hidden="true" /> {s}: <span className="font-semibold text-ink">{format(m.values[i] ?? 0)}</span>
                    </p>
                  ))}
                  <p className="mt-1 border-t border-line pt-1 font-semibold text-ink">Total: {format(totals[mi]!)}</p>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>
      <ol className="mt-2 flex gap-2 text-center text-[11px] text-muted sm:gap-3" aria-hidden="true">
        {months.map((m) => <li key={m.label} className="flex-1">{m.label}</li>)}
      </ol>
    </div>
  );
}
