"use client";

import { useState } from "react";
import type { EquityPoint } from "@/lib/types";
import { Plus } from "lucide-react";

function fmtUsd(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface EquityChartProps {
  points: EquityPoint[];
  onEmptyAction?: () => void;
}

export function EquityChart({ points, onEmptyAction }: EquityChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hideReal, setHideReal] = useState(false);
  const [hideRaw, setHideRaw] = useState(false);

  if (points.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100">
          <Plus aria-hidden="true" className="h-5 w-5 text-[#0F766E]" />
        </div>
        <h3 className="mt-3 text-sm font-medium text-slate-900">
          Belum ada histori kurva ekuitas
        </h3>
        <p className="mt-1 max-w-[34ch] text-xs text-slate-600">
          Catat posisi pertama atau gunakan Multi-Paste untuk membandingkan Real
          Cashflow dengan Pure Skill PnL.
        </p>
        {onEmptyAction ? (
          <button
            type="button"
            onClick={onEmptyAction}
            className="mt-4 cursor-pointer rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            Multi-Paste / Catat Trade
          </button>
        ) : null}
      </div>
    );
  }

  const chartPoints: EquityPoint[] =
    points.length === 1
      ? [
          {
            date: "Awal",
            label: "Awal",
            realCumulative: 0,
            rawCumulative: 0,
            dailyReal: 0,
            dailyRaw: 0,
          },
          points[0],
        ]
      : points;

  const width = 680;
  const height = 224;
  const padLeft = 54;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 28;

  const allValues = [0];
  for (let i = 0; i < chartPoints.length; i++) {
    if (!hideReal) allValues.push(chartPoints[i].realCumulative);
    if (!hideRaw) allValues.push(chartPoints[i].rawCumulative);
  }

  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const minVal = rawMin === rawMax ? rawMin - 10 : rawMin;
  const maxVal = rawMin === rawMax ? rawMax + 10 : rawMax;
  const span = maxVal - minVal || 10;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (i: number) =>
    padLeft + (i / Math.max(1, chartPoints.length - 1)) * plotW;
  const toY = (v: number) => padTop + (1 - (v - minVal) / span) * plotH;

  // 4 clean horizontal grid ticks
  const yTicks = [0, 0.33, 0.67, 1].map((t) =>
    Math.round((minVal + span * t) * 100) / 100
  );

  const realPath = chartPoints
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(p.realCumulative).toFixed(1)}`
    )
    .join(" ");

  const rawPath = chartPoints
    .map(
      (p, i) =>
        `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(p.rawCumulative).toFixed(1)}`
    )
    .join(" ");

  const activeIdx = hoverIdx !== null ? hoverIdx : chartPoints.length - 1;
  const activePoint = chartPoints[activeIdx];
  const latest = chartPoints[chartPoints.length - 1];

  // Sparse X-axis tick indices (max 5 labels)
  const xStep = Math.max(1, Math.ceil((chartPoints.length - 1) / 4));

  return (
    <div>
      {/* Interactive Legend (circle icons + aria-pressed per charts.md §2c) */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={!hideReal}
            onClick={() => setHideReal((v) => !v)}
            className={`cursor-pointer inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 ${
              !hideReal
                ? "border-slate-200 bg-slate-50 text-slate-900"
                : "border-slate-200 bg-white text-slate-400"
            }`}
          >
            <span
              className="h-2 w-2 rounded-full bg-[#0F766E]"
              aria-hidden="true"
            />
            <span>Real Cashflow</span>
            <span className="font-semibold tabular-nums">
              {fmtUsd(activePoint.realCumulative)}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={!hideRaw}
            onClick={() => setHideRaw((v) => !v)}
            className={`cursor-pointer inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 ${
              !hideRaw
                ? "border-slate-200 bg-slate-50 text-slate-700"
                : "border-slate-200 bg-white text-slate-400"
            }`}
          >
            <span
              className="h-2 w-2 rounded-full bg-slate-500"
              aria-hidden="true"
            />
            <span>Pure Skill (Raw)</span>
            <span className="font-semibold tabular-nums">
              {fmtUsd(activePoint.rawCumulative)}
            </span>
          </button>
        </div>

        <span className="text-xs font-medium tabular-nums text-slate-600">
          {activePoint.date}
        </span>
      </div>

      {/* Chart Container with mandatory role="img" + descriptive aria-label */}
      <div
        role="img"
        aria-label={`Grafik perbandingan kumulatif PnL: Real Cashflow ${fmtUsd(latest.realCumulative)} versus Pure Skill ${fmtUsd(latest.rawCumulative)} sepanjang ${points.length} hari aktif.`}
        className="relative w-full"
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full select-none overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Horizontal-only dashed gridlines (charts.md §2e) */}
          {yTicks.map((tickVal, idx) => {
            const y = toY(tickVal);
            return (
              <g key={`ytick_${idx}`}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#475569"
                  fontSize="11"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {fmtUsd(tickVal)}
                </text>
              </g>
            );
          })}

          {/* Sparse X-axis labels without axis line or tick lines */}
          {chartPoints.map((pt, idx) => {
            if (idx % xStep !== 0 && idx !== chartPoints.length - 1) {
              return null;
            }
            return (
              <text
                key={`xtick_${idx}`}
                x={toX(idx)}
                y={height - 6}
                textAnchor={
                  idx === 0
                    ? "start"
                    : idx === chartPoints.length - 1
                      ? "end"
                      : "middle"
                }
                fill="#475569"
                fontSize="11"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {pt.label}
              </text>
            );
          })}

          {/* Context Series: Pure Skill (muted dashed per charts.md §1d) */}
          {!hideRaw ? (
            <path
              d={rawPath}
              fill="none"
              stroke="#64748B"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              strokeOpacity="0.85"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Focal Primary Series: Real Cashflow (#0F766E full strength) */}
          {!hideReal ? (
            <path
              d={realPath}
              fill="none"
              stroke="#0F766E"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Dashed hover crosshair + dots */}
          {chartPoints.map((pt, idx) => {
            const cx = toX(idx);
            const cyReal = toY(pt.realCumulative);
            const cyRaw = toY(pt.rawCumulative);
            const isHovered = hoverIdx === idx;
            const slotWidth = plotW / Math.max(1, chartPoints.length);

            return (
              <g key={`pt_${pt.date}_${idx}`}>
                {isHovered ? (
                  <>
                    <line
                      x1={cx}
                      y1={padTop}
                      x2={cx}
                      y2={height - padBottom}
                      stroke="#94A3B8"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    {!hideRaw ? (
                      <circle
                        cx={cx}
                        cy={cyRaw}
                        r="3.5"
                        fill="#64748B"
                        stroke="#FFFFFF"
                        strokeWidth="1.5"
                      />
                    ) : null}
                    {!hideReal ? (
                      <circle
                        cx={cx}
                        cy={cyReal}
                        r="4.5"
                        fill="#0F766E"
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                    ) : null}
                  </>
                ) : null}
                <rect
                  x={cx - slotWidth / 2}
                  y={padTop}
                  width={slotWidth}
                  height={plotH}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onTouchStart={() => setHoverIdx(idx)}
                />
              </g>
            );
          })}
        </svg>

        {/* Custom Hover Tooltip Card (charts.md §2a) */}
        {hoverIdx !== null ? (
          <div className="pointer-events-none absolute right-2 top-2 rounded-md border border-slate-200 bg-white px-3 py-2 shadow-[0_4px_16px_rgba(15,23,42,0.08)]">
            <p className="mb-1 text-xs font-medium text-slate-600">
              {activePoint.date}
            </p>
            <ul className="space-y-0.5 text-xs">
              {!hideReal ? (
                <li className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full bg-[#0F766E]"
                    aria-hidden="true"
                  />
                  <span className="text-slate-600">Real Cashflow</span>
                  <span className="ml-auto pl-3 font-semibold tabular-nums text-slate-900">
                    {fmtUsd(activePoint.realCumulative)}
                  </span>
                </li>
              ) : null}
              {!hideRaw ? (
                <li className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 rounded-full bg-slate-500"
                    aria-hidden="true"
                  />
                  <span className="text-slate-600">Pure Skill</span>
                  <span className="ml-auto pl-3 font-semibold tabular-nums text-slate-900">
                    {fmtUsd(activePoint.rawCumulative)}
                  </span>
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
