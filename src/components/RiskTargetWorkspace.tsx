"use client";

import { useMemo, useState } from "react";
import { DEFAULT_TRADING_PLAN } from "@/lib/pnl";
import type { DisciplineCounters, TradingPlan } from "@/lib/types";
import { AlertTriangle, Calculator, Check, Loader2, ShieldAlert } from "lucide-react";

function fmtUsd(val: number, withPlus = true): string {
  const sign = val > 0 ? (withPlus ? "+" : "") : val < 0 ? "-" : "";
  return `${sign}$${Math.abs(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

const INPUT_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1";

interface TargetGuardrailStripProps {
  counters: DisciplineCounters;
  onOpenRiskTab: () => void;
}

export function TargetGuardrailStrip({
  counters,
  onOpenRiskTab,
}: TargetGuardrailStripProps) {
  const weekClampedPct = Math.max(
    0,
    Math.min(100, Math.round(counters.weeklyProgressPct))
  );
  const monthClampedPct = Math.max(
    0,
    Math.min(100, Math.round(counters.monthlyProgressPct))
  );

  const weekStatusText =
    counters.weeklyProgressPct >= 100
      ? "Target tercapai"
      : counters.weekRealPnl < 0
        ? "Defisit minggu ini"
        : "On track";

  const monthStatusText =
    counters.monthlyProgressPct >= 100
      ? "Target tercapai"
      : counters.monthRealPnl < 0
        ? "Defisit bulan ini"
        : "On track";

  return (
    <section aria-label="Target periodik dan batas risiko harian" className="space-y-3">
      {/* Circuit-breaker lockout alert if daily -2R loss limit is breached */}
      {counters.isDailyLockedOut ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
        >
          <ShieldAlert
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
          />
          <div>
            <p className="font-semibold">
              Batas Stop Loss Harian (-{counters.dailyMaxLossR}R / -
              {fmtUsd(counters.dailyMaxLossUsd, false)}) Tercapai
            </p>
            <p className="mt-0.5 text-red-700">
              Real PnL hari ini {fmtUsd(counters.todayRealPnl)} ({counters.todayR}
              R). Hentikan eksekusi uang asli hari ini untuk mencegah revenge
              trade; gunakan hanya akun voucher bila ada setup A+.
            </p>
          </div>
        </div>
      ) : counters.realLossStreakCount >= 2 ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-[#B45309]"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <div>
            <span className="font-semibold">
              Peringatan Tilt ({counters.realLossStreakCount}x Loss Uang Asli
              Beruntun):{" "}
            </span>
            <span>
              Turunkan risiko ke 0.5R (${(counters.oneRUsd * 0.5).toFixed(2)})
              pada posisi berikutnya sampai ritme kembali positif.
            </span>
          </div>
        </div>
      ) : null}

      {/* Unified 3-Column Discipline Bar Card */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-display font-semibold text-slate-900">
              Counter Target &amp; Disiplin Risiko
            </span>
            <span className="rounded-sm bg-[#F0FDFA] px-2 py-0.5 font-medium tabular-nums text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/20">
              1R = ${counters.oneRUsd.toFixed(2)} ({counters.riskPerTradePct}% dr{" "}
              {counters.isUsingFallbackCapital ? "Ref " : ""}$
              {counters.effectiveCapital.toFixed(0)})
            </span>
            {counters.skillStreakCount > 0 ? (
              <span
                className={`rounded-sm px-2 py-0.5 font-medium tabular-nums ring-1 ring-inset ${
                  counters.skillStreakType === "win"
                    ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                    : "bg-amber-50 text-[#B45309] ring-amber-600/20"
                }`}
              >
                Streak: {counters.skillStreakCount}
                {counters.skillStreakType === "win" ? "W ↑" : "L ↓"}
              </span>
            ) : null}
            {counters.totalFeesPaid > 0 ? (
              <span
                className={`rounded-sm px-2 py-0.5 font-medium tabular-nums ring-1 ring-inset ${
                  counters.feeDragPct > 25
                    ? "bg-red-50 text-red-700 ring-red-600/20"
                    : "bg-slate-100 text-slate-700 ring-slate-500/20"
                }`}
              >
                Fee Terbayar: ${counters.totalFeesPaid.toFixed(2)} (
                {counters.feeDragPct}% Gross Win)
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onOpenRiskTab}
            className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
          >
            <Calculator aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Kalkulator 1R &amp; Atur Target →</span>
          </button>
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* Track 1: Daily Guardrail */}
          <div className="px-5 py-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">
                Hari Ini ({counters.todayTradeCount} trade)
              </span>
              <span
                className={`font-semibold tabular-nums ${
                  counters.todayRealPnl > 0
                    ? "text-emerald-700"
                    : counters.todayRealPnl < 0
                      ? "text-red-700"
                      : "text-slate-900"
                }`}
              >
                {fmtUsd(counters.todayRealPnl)} ({counters.todayR > 0 ? "+" : ""}
                {counters.todayR}R)
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={100 - counters.dailyLossUsedPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Sisa batas aman harian ${100 - counters.dailyLossUsedPct}%`}
            >
              <div
                className={`h-full rounded-full ${
                  counters.isDailyLockedOut
                    ? "bg-red-600"
                    : counters.dailyLossUsedPct >= 50
                      ? "bg-[#B45309]"
                      : "bg-[#0F766E]"
                }`}
                style={{ width: `${Math.max(4, 100 - counters.dailyLossUsedPct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-600">
              <span>
                Batas Stop: -{counters.dailyMaxLossR}R (-$
                {counters.dailyMaxLossUsd.toFixed(2)})
              </span>
              <span>
                Buffer: ${counters.dailyBufferRemainingUsd.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Track 2: Weekly Target */}
          <div className="px-5 py-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">
                Minggu Ini ({weekStatusText})
              </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {fmtUsd(counters.weekRealPnl)} / $
                {counters.weeklyTargetUsd.toFixed(2)}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={weekClampedPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progres target mingguan ${counters.weeklyProgressPct}%`}
            >
              <div
                className={`h-full rounded-full ${
                  counters.weekRealPnl < 0 ? "bg-red-600" : "bg-[#0F766E]"
                }`}
                style={{ width: `${weekClampedPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-600">
              <span>
                {counters.weeklyProgressPct}% ({counters.weekCurrentR > 0 ? "+" : ""}
                {counters.weekCurrentR}R / +{counters.weeklyTargetR}R)
              </span>
              {counters.weekVoucherHarvest > 0 ? (
                <span className="text-emerald-700">
                  Voucher +{fmtUsd(counters.weekVoucherHarvest, false)}
                </span>
              ) : (
                <span>Target {counters.weeklyTargetPct}%/mgg</span>
              )}
            </div>
          </div>

          {/* Track 3: Monthly Target */}
          <div className="px-5 py-3.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">
                Bulan Ini ({monthStatusText})
              </span>
              <span className="font-semibold tabular-nums text-slate-900">
                {fmtUsd(counters.monthRealPnl)} / $
                {counters.monthlyTargetUsd.toFixed(2)}
              </span>
            </div>
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={monthClampedPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progres target bulanan ${counters.monthlyProgressPct}%`}
            >
              <div
                className={`h-full rounded-full ${
                  counters.monthRealPnl < 0 ? "bg-red-600" : "bg-[#0F766E]"
                }`}
                style={{ width: `${monthClampedPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-600">
              <span>
                {counters.monthlyProgressPct}% ({counters.monthCurrentR > 0 ? "+" : ""}
                {counters.monthCurrentR}R / +{counters.monthlyTargetR}R)
              </span>
              <span>
                Expectancy: {fmtUsd(counters.expectancyRealUsd)}/trade
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

interface RiskTargetFullViewProps {
  counters: DisciplineCounters;
  initialPlan: TradingPlan | null;
  onPlanSaved: (msg: string) => void;
}

export function RiskTargetFullView({
  counters,
  initialPlan,
  onPlanSaved,
}: RiskTargetFullViewProps) {
  const plan = initialPlan ?? DEFAULT_TRADING_PLAN;

  // Plan editor state
  const [baseCapOverride, setBaseCapOverride] = useState(
    plan.base_capital_override !== null && plan.base_capital_override !== undefined
      ? String(plan.base_capital_override)
      : ""
  );
  const [riskPct, setRiskPct] = useState(String(plan.risk_per_trade_pct));
  const [dailyMaxR, setDailyMaxR] = useState(String(plan.daily_max_loss_r));
  const [weeklyPct, setWeeklyPct] = useState(String(plan.weekly_target_pct));
  const [monthlyPct, setMonthlyPct] = useState(String(plan.monthly_target_pct));
  const [weeklyUsdOverride, setWeeklyUsdOverride] = useState(
    plan.weekly_target_usd_override !== null &&
      plan.weekly_target_usd_override !== undefined
      ? String(plan.weekly_target_usd_override)
      : ""
  );
  const [monthlyUsdOverride, setMonthlyUsdOverride] = useState(
    plan.monthly_target_usd_override !== null &&
      plan.monthly_target_usd_override !== undefined
      ? String(plan.monthly_target_usd_override)
      : ""
  );
  const [makerFeePct, setMakerFeePct] = useState(String(plan.maker_fee_pct));
  const [takerFeePct, setTakerFeePct] = useState(String(plan.taker_fee_pct));
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  // Interactive 1R Futures Position Size & Anti-Fee Calculator state
  const [calcMode, setCalcMode] = useState<"pct" | "price">("pct");
  const [riskMultiplierR, setRiskMultiplierR] = useState("1");
  const [slDistancePct, setSlDistancePct] = useState("2.0");
  const [targetRr, setTargetRr] = useState("2.0");
  const [entryPrice, setEntryPrice] = useState("95000");
  const [stopPrice, setStopPrice] = useState("93100");
  const [tpPrice, setTpPrice] = useState("98800");
  const [calcLeverage, setCalcLeverage] = useState("20");
  const [orderExecution, setOrderExecution] = useState<"maker" | "taker">(
    "maker"
  );

  const liveCapital =
    baseCapOverride.trim() !== "" && Number(baseCapOverride) > 0
      ? Number(baseCapOverride)
      : counters.effectiveCapital;

  const liveOneR =
    Math.round(liveCapital * ((Number(riskPct) || 3.5) / 100) * 100) / 100;

  const sizingResult = useMemo(() => {
    const riskR = Math.max(0.1, Number(riskMultiplierR) || 1);
    const riskBudgetUsd = liveOneR * riskR;
    const lev = Math.max(1, Number(calcLeverage) || 20);
    const feeRatePct =
      orderExecution === "maker"
        ? Number(makerFeePct) || 0.02
        : Number(takerFeePct) || 0.055;

    let slPct = Math.max(0.05, Number(slDistancePct) || 2);
    let rr = Math.max(0.2, Number(targetRr) || 2);
    let direction: "LONG" | "SHORT" = "LONG";
    let qtyCoin: number | null = null;

    if (calcMode === "price") {
      const ep = Number(entryPrice) || 0;
      const sp = Number(stopPrice) || 0;
      const tp = Number(tpPrice) || 0;
      if (ep > 0 && sp > 0 && ep !== sp) {
        direction = sp < ep ? "LONG" : "SHORT";
        slPct = (Math.abs(ep - sp) / ep) * 100;
        if (tp > 0) {
          const rewardMove = Math.abs(tp - ep);
          const riskMove = Math.abs(ep - sp);
          rr = riskMove > 0 ? rewardMove / riskMove : rr;
        }
      }
    }

    // Position Notional = Risk $ / (SL % / 100)
    const notionalUsd = slPct > 0 ? riskBudgetUsd / (slPct / 100) : 0;
    const marginRequiredUsd = notionalUsd / lev;
    if (calcMode === "price" && Number(entryPrice) > 0) {
      qtyCoin = notionalUsd / Number(entryPrice);
    }

    // Round-trip fee (open + close) on notional
    const roundTripFeeUsd = notionalUsd * ((feeRatePct * 2) / 100);
    const feeShareOfRiskPct =
      riskBudgetUsd > 0 ? (roundTripFeeUsd / riskBudgetUsd) * 100 : 0;

    const grossTargetUsd = riskBudgetUsd * rr;
    const netWinAfterFeeUsd = grossTargetUsd - roundTripFeeUsd;
    const netLossAfterFeeUsd = riskBudgetUsd + roundTripFeeUsd;
    const effectiveNetRr =
      netLossAfterFeeUsd > 0 ? netWinAfterFeeUsd / netLossAfterFeeUsd : 0;

    const warnings: string[] = [];
    if (marginRequiredUsd > liveCapital) {
      warnings.push(
        `Margin yang dibutuhkan ($${marginRequiredUsd.toFixed(2)}) melebihi modal ($${liveCapital.toFixed(2)}). Naikkan leverage atau perlebar jarak Stop Loss.`
      );
    }
    if (feeShareOfRiskPct > 20) {
      warnings.push(
        `Jebakan Fee: Estimasi fee buka-tutup ($${roundTripFeeUsd.toFixed(2)}) memakan ${feeShareOfRiskPct.toFixed(0)}% dari jatah risiko! Gunakan Limit Order (Maker) atau hindari SL terlalu sempit.`
      );
    }
    if (notionalUsd > 0 && notionalUsd < 5.5) {
      warnings.push(
        `Notional posisi ($${notionalUsd.toFixed(2)}) di bawah batas minimum mayoritas kontrak futures CEX (~$5).`
      );
    }

    return {
      direction,
      riskBudgetUsd,
      slPct,
      rr,
      notionalUsd,
      marginRequiredUsd,
      qtyCoin,
      roundTripFeeUsd,
      feeShareOfRiskPct,
      netWinAfterFeeUsd,
      netLossAfterFeeUsd,
      effectiveNetRr,
      warnings,
    };
  }, [
    calcMode,
    riskMultiplierR,
    liveOneR,
    liveCapital,
    slDistancePct,
    targetRr,
    entryPrice,
    stopPrice,
    tpPrice,
    calcLeverage,
    orderExecution,
    makerFeePct,
    takerFeePct,
  ]);

  // 4-Week & 12-Week Compounding Projection Table
  const compoundingRows = useMemo(() => {
    const wPct = Math.max(0, Number(weeklyPct) || 12) / 100;
    const checkpoints = [1, 2, 4, 8, 12];
    return checkpoints.map((wk) => {
      const projected = liveCapital * Math.pow(1 + wPct, wk);
      const nextOneR = projected * ((Number(riskPct) || 3.5) / 100);
      return {
        week: wk,
        capital: projected,
        gain: projected - liveCapital,
        oneR: nextOneR,
      };
    });
  }, [liveCapital, weeklyPct, riskPct]);

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedOk(false);
    try {
      const res = await fetch("/api/plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseCapitalOverride: baseCapOverride.trim() || null,
          riskPerTradePct: Number(riskPct) || 3.5,
          dailyMaxLossR: Number(dailyMaxR) || 2,
          weeklyTargetPct: Number(weeklyPct) || 12,
          monthlyTargetPct: Number(monthlyPct) || 40,
          weeklyTargetUsdOverride: weeklyUsdOverride.trim() || null,
          monthlyTargetUsdOverride: monthlyUsdOverride.trim() || null,
          makerFeePct: Number(makerFeePct) || 0.02,
          takerFeePct: Number(takerFeePct) || 0.055,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan rencana target");
      }
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
      onPlanSaved("Konfigurasi Target & Risiko 1R berhasil diperbarui.");
    } catch (err) {
      onPlanSaved(
        err instanceof Error ? err.message : "Gagal menyimpan rencana"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <TargetGuardrailStrip counters={counters} onOpenRiskTab={() => {}} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Left: Interactive 1R Position Size & Anti-Fee Calculator */}
        <section
          aria-label="Kalkulator ukuran posisi futures"
          className="rounded-lg border border-slate-200 bg-white overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Kalkulator Position Size 1R &amp; Anti-Jebakan Fee
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Hitung notional &amp; margin yang tepat sebelum entry agar loss
                maksimal terkunci di 1R
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Mode kalkulator"
              className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={calcMode === "pct"}
                onClick={() => setCalcMode("pct")}
                className={`cursor-pointer rounded-sm px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  calcMode === "pct"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                % Jarak SL
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={calcMode === "price"}
                onClick={() => setCalcMode("price")}
                className={`cursor-pointer rounded-sm px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  calcMode === "price"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Harga Entry/SL
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {/* Risk unit R selector + Order Execution */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Jatah Risiko Posisi Ini (1R = ${liveOneR.toFixed(2)})
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { r: "0.5", label: "0.5R" },
                    { r: "1", label: "1R" },
                    { r: "1.5", label: "1.5R" },
                    { r: "2", label: "2R" },
                  ].map((opt) => (
                    <button
                      key={opt.r}
                      type="button"
                      aria-pressed={riskMultiplierR === opt.r}
                      onClick={() => setRiskMultiplierR(opt.r)}
                      className={`cursor-pointer rounded-md border py-1.5 text-xs font-medium tabular-nums transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                        riskMultiplierR === opt.r
                          ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E] font-semibold"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Eksekusi Order (Dampak Fee)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={orderExecution === "maker"}
                    onClick={() => setOrderExecution("maker")}
                    className={`cursor-pointer rounded-md border py-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      orderExecution === "maker"
                        ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E] font-semibold"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Limit Maker ({makerFeePct}%)
                  </button>
                  <button
                    type="button"
                    aria-pressed={orderExecution === "taker"}
                    onClick={() => setOrderExecution("taker")}
                    className={`cursor-pointer rounded-md border py-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      orderExecution === "taker"
                        ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E] font-semibold"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    Market Taker ({takerFeePct}%)
                  </button>
                </div>
              </div>
            </div>

            {calcMode === "pct" ? (
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="calc-sl-pct"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Jarak Stop Loss (%)
                  </label>
                  <input
                    id="calc-sl-pct"
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={slDistancePct}
                    onChange={(e) => setSlDistancePct(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-rr"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Target Risk:Reward (R)
                  </label>
                  <input
                    id="calc-rr"
                    type="number"
                    step="0.1"
                    min="0.5"
                    value={targetRr}
                    onChange={(e) => setTargetRr(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-lev-pct"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Leverage CEX (x)
                  </label>
                  <input
                    id="calc-lev-pct"
                    type="number"
                    min="1"
                    max="200"
                    value={calcLeverage}
                    onChange={(e) => setCalcLeverage(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label
                    htmlFor="calc-entry"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Entry Price
                  </label>
                  <input
                    id="calc-entry"
                    type="number"
                    step="any"
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-sl-price"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Stop Loss Price
                  </label>
                  <input
                    id="calc-sl-price"
                    type="number"
                    step="any"
                    value={stopPrice}
                    onChange={(e) => setStopPrice(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-tp-price"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Take Profit Price
                  </label>
                  <input
                    id="calc-tp-price"
                    type="number"
                    step="any"
                    value={tpPrice}
                    onChange={(e) => setTpPrice(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="calc-lev-price"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Leverage (x)
                  </label>
                  <input
                    id="calc-lev-price"
                    type="number"
                    min="1"
                    max="200"
                    value={calcLeverage}
                    onChange={(e) => setCalcLeverage(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
              </div>
            )}

            {/* Output Readout */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] p-3">
                  <p className="text-[11px] font-medium text-[#0F766E]">
                    Position Size (Notional)
                  </p>
                  <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-slate-900">
                    ${sizingResult.notionalUsd.toFixed(2)}
                  </p>
                  {sizingResult.qtyCoin !== null ? (
                    <p className="text-[11px] tabular-nums text-slate-600">
                      Qty: {sizingResult.qtyCoin.toFixed(4)}
                    </p>
                  ) : (
                    <p className="text-[11px] tabular-nums text-slate-600">
                      SL {sizingResult.slPct.toFixed(2)}%
                    </p>
                  )}
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-600">
                    Margin Dibutuhkan
                  </p>
                  <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-slate-900">
                    ${sizingResult.marginRequiredUsd.toFixed(2)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-600">
                    pada {calcLeverage}x
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-600">
                    Net Rugi jika SL (+Fee)
                  </p>
                  <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-red-700">
                    -${sizingResult.netLossAfterFeeUsd.toFixed(2)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-600">
                    Fee: ${sizingResult.roundTripFeeUsd.toFixed(2)}
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-600">
                    Net Profit jika TP
                  </p>
                  <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-emerald-700">
                    +${Math.max(0, sizingResult.netWinAfterFeeUsd).toFixed(2)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-600">
                    Real R:R 1:{sizingResult.effectiveNetRr.toFixed(2)}
                  </p>
                </div>
              </div>

              {sizingResult.warnings.length > 0 ? (
                <ul role="list" className="space-y-1.5 pt-1">
                  {sizingResult.warnings.map((w, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-[#B45309]"
                    >
                      <AlertTriangle
                        aria-hidden="true"
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                      />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            {/* Compounding Projection Table */}
            <div className="pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
                Proyeksi Compounding Modal ${liveCapital.toFixed(0)} (+
                {Number(weeklyPct) || 12}%/Minggu)
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left font-medium text-slate-600">
                        Minggu Ke-
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium text-slate-600">
                        Estimasi Ekuitas
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium text-slate-600">
                        Pertumbuhan Bersih
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium text-slate-600">
                        Jatah 1R Baru
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {compoundingRows.map((row) => (
                      <tr key={row.week}>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          Minggu {row.week}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold tabular-nums text-slate-900">
                          ${row.capital.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums text-emerald-700">
                          +${row.gain.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">
                          ${row.oneR.toFixed(2)}/trade
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Persistent Target & Guardrail Plan Form */}
        <section
          aria-label="Konfigurasi target dan batas risiko"
          className="rounded-lg border border-slate-200 bg-white p-5"
        >
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Parameter Target &amp; Guardrail Akun
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Disimpan ke cloud sehingga sinkron saat dibuka di PC maupun HP.
          </p>

          <form onSubmit={handleSavePlan} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="plan-base-cap"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Patokan Modal Uang Asli (USDT)
              </label>
              <input
                id="plan-base-cap"
                type="number"
                step="any"
                min="0"
                value={baseCapOverride}
                onChange={(e) => setBaseCapOverride(e.target.value)}
                placeholder={`Otomatis mengikuti Ekuitas Live ($${counters.effectiveCapital.toFixed(2)})`}
                className={`${INPUT_CLASS} tabular-nums`}
              />
              <p className="mt-1 text-[11px] text-slate-600">
                Isi misal <code>25</code>, <code>50</code>, atau{" "}
                <code>100</code> bila ingin mengunci patokan modal tetap.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="plan-risk-pct"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Risiko per Trade / 1R (%)
                </label>
                <input
                  id="plan-risk-pct"
                  type="number"
                  step="0.1"
                  min="0.2"
                  max="50"
                  value={riskPct}
                  onChange={(e) => setRiskPct(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor="plan-daily-max-r"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Stop Loss Harian (R)
                </label>
                <input
                  id="plan-daily-max-r"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="20"
                  value={dailyMaxR}
                  onChange={(e) => setDailyMaxR(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
            </div>

            {/* Quick preset buttons for small accounts */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "Konservatif (2% • 8%/mgg)", r: "2.0", w: "8", m: "30" },
                { label: "Ideal $20-$100 (3.5% • 12%/mgg)", r: "3.5", w: "12", m: "40" },
                { label: "Agresif (5% • 18%/mgg)", r: "5.0", w: "18", m: "55" },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setRiskPct(preset.r);
                    setWeeklyPct(preset.w);
                    setMonthlyPct(preset.m);
                  }}
                  className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <label
                  htmlFor="plan-week-pct"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Target Mingguan (%)
                </label>
                <input
                  id="plan-week-pct"
                  type="number"
                  step="1"
                  min="1"
                  value={weeklyPct}
                  onChange={(e) => setWeeklyPct(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor="plan-month-pct"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Target Bulanan (%)
                </label>
                <input
                  id="plan-month-pct"
                  type="number"
                  step="1"
                  min="1"
                  value={monthlyPct}
                  onChange={(e) => setMonthlyPct(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="plan-week-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Override Mingguan ($)
                </label>
                <input
                  id="plan-week-usd"
                  type="number"
                  step="any"
                  min="0"
                  value={weeklyUsdOverride}
                  onChange={(e) => setWeeklyUsdOverride(e.target.value)}
                  placeholder="Opsional ($ tetap)"
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor="plan-month-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Override Bulanan ($)
                </label>
                <input
                  id="plan-month-usd"
                  type="number"
                  step="any"
                  min="0"
                  value={monthlyUsdOverride}
                  onChange={(e) => setMonthlyUsdOverride(e.target.value)}
                  placeholder="Opsional ($ tetap)"
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="plan-maker-fee"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Fee Maker CEX (%)
                </label>
                <input
                  id="plan-maker-fee"
                  type="number"
                  step="0.001"
                  min="0"
                  value={makerFeePct}
                  onChange={(e) => setMakerFeePct(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              <div>
                <label
                  htmlFor="plan-taker-fee"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Fee Taker CEX (%)
                </label>
                <input
                  id="plan-taker-fee"
                  type="number"
                  step="0.001"
                  min="0"
                  value={takerFeePct}
                  onChange={(e) => setTakerFeePct(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="cursor-pointer flex w-full items-center justify-center gap-2 rounded-md bg-[#0F766E] py-2.5 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
              >
                {saving ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                  />
                ) : savedOk ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5" />
                ) : null}
                <span>
                  {savedOk
                    ? "Tersimpan ke Cloud"
                    : "Simpan Parameter Target & 1R"}
                </span>
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
