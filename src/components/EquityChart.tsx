"use client";

import { useState } from "react";
import type { EquityPoint } from "@/lib/types";

function fmtUsd(n: number): string {
  const sign = n > 0 ? "+" : n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function EquityChart({ points }: { points: EquityPoint[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="h-52 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/40 text-center px-4">
        <p className="text-sm text-slate-400 font-medium">
          Belum ada data kurva ekuitas
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Catat atau import minimal 1 closed trade untuk melihat perbandingan
          Real Cashflow vs Pure Skill PnL.
        </p>
      </div>
    );
  }

  const chartPoints: EquityPoint[] =
    points.length === 1
      ? [
          {
            date: "Start",
            label: "Start",
            realCumulative: 0,
            rawCumulative: 0,
            dailyReal: 0,
            dailyRaw: 0,
          },
          points[0],
        ]
      : points;

  const width = 680;
  const height = 220;
  const padX = 18;
  const padY = 24;

  const allValues = [0];
  for (let i = 0; i < chartPoints.length; i++) {
    allValues.push(chartPoints[i].realCumulative, chartPoints[i].rawCumulative);
  }

  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const span = maxVal - minVal || 10;

  const toX = (i: number) =>
    padX + (i / (chartPoints.length - 1)) * (width - padX * 2);
  const toY = (v: number) =>
    height - padY - ((v - minVal) / span) * (height - padY * 2);

  const realPath = chartPoints
    .map((p, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(p.realCumulative).toFixed(1)}`)
    .join(" ");

  const rawPath = chartPoints
    .map((p, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(p.rawCumulative).toFixed(1)}`)
    .join(" ");

  const zeroY = toY(0);
  const areaPath = `${realPath} L${toX(chartPoints.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${toX(0).toFixed(1)},${zeroY.toFixed(1)} Z`;

  const activePoint =
    hoverIdx !== null ? chartPoints[hoverIdx] : chartPoints[chartPoints.length - 1];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
            <span className="w-3 h-0.5 bg-emerald-400 inline-block rounded" />
            Real Wallet: {fmtUsd(activePoint.realCumulative)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-amber-400 inline-block" />
            Pure Skill: {fmtUsd(activePoint.rawCumulative)}
          </span>
        </div>
        <span className="text-slate-400 font-mono text-[11px]">
          {activePoint.date}
        </span>
      </div>

      <div className="relative w-full overflow-hidden rounded-xl bg-slate-950/60 border border-slate-800/80 p-2">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-48 overflow-visible select-none"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="realPnlGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Zero baseline */}
          <line
            x1={padX}
            y1={zeroY}
            x2={width - padX}
            y2={zeroY}
            stroke="#334155"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          {/* Area under Real Wallet curve */}
          <path d={areaPath} fill="url(#realPnlGrad)" />

          {/* Raw Skill dashed curve */}
          <path
            d={rawPath}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2"
            strokeDasharray="6 5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Real Wallet solid curve */}
          <path
            d={realPath}
            fill="none"
            stroke="#10b981"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Interactive hover targets */}
          {chartPoints.map((pt, idx) => {
            const cx = toX(idx);
            const cyReal = toY(pt.realCumulative);
            const cyRaw = toY(pt.rawCumulative);
            const isActive = hoverIdx === idx || (hoverIdx === null && idx === chartPoints.length - 1);
            return (
              <g key={`${pt.date}_${idx}`}>
                {isActive ? (
                  <>
                    <line
                      x1={cx}
                      y1={padY / 2}
                      x2={cx}
                      y2={height - padY / 2}
                      stroke="#475569"
                      strokeWidth="1"
                    />
                    <circle
                      cx={cx}
                      cy={cyRaw}
                      r="4"
                      fill="#f59e0b"
                      stroke="#090d16"
                      strokeWidth="1.5"
                    />
                    <circle
                      cx={cx}
                      cy={cyReal}
                      r="5"
                      fill="#10b981"
                      stroke="#090d16"
                      strokeWidth="2"
                    />
                  </>
                ) : null}
                <rect
                  x={cx - width / chartPoints.length / 2}
                  y={0}
                  width={width / chartPoints.length}
                  height={height}
                  fill="transparent"
                  className="cursor-crosshair"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onTouchStart={() => setHoverIdx(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
