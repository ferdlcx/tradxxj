"use client";

import { useMemo, useState } from "react";
import { formatIdr } from "@/lib/coingecko";
import { MARGIN_SOURCE_META } from "@/lib/exchanges";
import type { CexAccount, Trade } from "@/lib/types";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

interface PnlCalendarProps {
  trades: Trade[];
  accounts: CexAccount[];
  selectedAccountId: string;
  dailyTargetUsd: number;
  dailyMaxLossUsd: number;
  usdToIdr: number;
  onOpenTradeModal?: () => void;
}

interface DayBucket {
  dateKey: string;
  realPnl: number;
  rawPnl: number;
  voucherSaved: number;
  tradeCount: number;
  winCount: number;
  lossCount: number;
  trades: Trade[];
}

interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

interface CalendarWeekRow {
  weekIndex: number;
  days: CalendarDayCell[];
  totalPnl: number;
  tradeCount: number;
}

const WEEKDAY_LABELS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function toLocalDateKey(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(y || 1970, (m || 1) - 1, d || 1);
}

function fmtUsd(val: number, withPlus = true): string {
  const sign = val > 0 ? (withPlus ? "+" : "") : val < 0 ? "-" : "";
  return `${sign}$${Math.abs(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtCompactUsd(val: number): string {
  const sign = val > 0 ? "+" : val < 0 ? "-" : "";
  const abs = Math.abs(val);
  if (abs >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(1)}k`;
  }
  return `${sign}$${abs.toFixed(2)}`;
}

function fmtCompactIdr(val: number): string {
  const sign = val > 0 ? "+" : val < 0 ? "-" : "";
  const abs = Math.abs(val);
  if (abs >= 1_000_000) {
    const scaled = (abs / 1_000_000).toFixed(1).replace(/\.0$/, "");
    return `${sign}Rp${scaled.replace(".", ",")}jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp${Math.round(abs / 1_000)}rb`;
  }
  return `${sign}Rp${Math.round(abs)}`;
}

export function PnlCalendar({
  trades,
  accounts,
  selectedAccountId,
  dailyTargetUsd,
  dailyMaxLossUsd,
  usdToIdr,
  onOpenTradeModal,
}: PnlCalendarProps) {
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [pnlMode, setPnlMode] = useState<"real" | "raw">("real");
  const [currency, setCurrency] = useState<"USD" | "IDR">("USD");
  const [selectedDateKey, setSelectedDateKey] = useState(
    () => toLocalDateKey(new Date())
  );

  const safeUsdToIdr = usdToIdr > 0 ? usdToIdr : 16250;

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  const dayBuckets = useMemo(() => {
    const map = new Map<string, DayBucket>();
    const filtered = trades.filter((t) => {
      if (t.status !== "closed") return false;
      if (selectedAccountId !== "all" && t.account_id !== selectedAccountId) {
        return false;
      }
      return true;
    });

    for (const tr of filtered) {
      const ts = new Date(tr.closed_at || tr.opened_at);
      if (Number.isNaN(ts.getTime())) continue;
      const key = toLocalDateKey(ts);
      const realPnl = Number(tr.real_net_pnl) || 0;
      const rawPnl = Number(tr.raw_net_pnl) || 0;
      const voucherSaved = Number(tr.voucher_absorbed_loss) || 0;
      const activePnl = pnlMode === "real" ? realPnl : rawPnl;

      const existing = map.get(key) ?? {
        dateKey: key,
        realPnl: 0,
        rawPnl: 0,
        voucherSaved: 0,
        tradeCount: 0,
        winCount: 0,
        lossCount: 0,
        trades: [],
      };

      existing.realPnl += realPnl;
      existing.rawPnl += rawPnl;
      existing.voucherSaved += voucherSaved;
      existing.tradeCount += 1;
      if (activePnl > 0) existing.winCount += 1;
      else if (activePnl < 0) existing.lossCount += 1;
      existing.trades.push(tr);
      map.set(key, existing);
    }

    for (const bucket of map.values()) {
      bucket.realPnl = Math.round(bucket.realPnl * 100) / 100;
      bucket.rawPnl = Math.round(bucket.rawPnl * 100) / 100;
      bucket.voucherSaved = Math.round(bucket.voucherSaved * 100) / 100;
      bucket.trades.sort(
        (a, b) =>
          new Date(b.closed_at || b.opened_at).getTime() -
          new Date(a.closed_at || a.opened_at).getTime()
      );
    }

    return map;
  }, [trades, selectedAccountId, pnlMode]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-`;

  const monthLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString("id-ID", {
      month: "long",
      year: "numeric",
    });
  }, [viewYear, viewMonth]);

  const { weeks, maxAbsDailyPnl, monthStats } = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const leadingCount = (firstDay.getDay() + 6) % 7; // Mon=0 .. Sun=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = Math.ceil((leadingCount + daysInMonth) / 7) * 7;

    const cells: CalendarDayCell[] = [];
    for (let i = 0; i < totalCells; i++) {
      const dt = new Date(viewYear, viewMonth, 1 - leadingCount + i);
      const dateKey = toLocalDateKey(dt);
      cells.push({
        dateKey,
        dayNumber: dt.getDate(),
        inCurrentMonth: dt.getMonth() === viewMonth && dt.getFullYear() === viewYear,
        isToday: dateKey === todayKey,
      });
    }

    let totalPnl = 0;
    let totalVoucherSaved = 0;
    let totalTrades = 0;
    let totalWins = 0;
    let greenDays = 0;
    let redDays = 0;
    let flatDays = 0;
    let targetHitDays = 0;
    let maxAbs = 0;
    let bestDay: { dayNumber: number; pnl: number } | null = null;
    let worstDay: { dayNumber: number; pnl: number } | null = null;

    const builtWeeks: CalendarWeekRow[] = [];
    for (let w = 0; w < cells.length; w += 7) {
      const rowDays = cells.slice(w, w + 7);
      let weekPnl = 0;
      let weekTrades = 0;

      for (const cell of rowDays) {
        if (!cell.inCurrentMonth) continue;
        const bucket = dayBuckets.get(cell.dateKey);
        if (!bucket || bucket.tradeCount === 0) continue;

        const dayPnl = pnlMode === "real" ? bucket.realPnl : bucket.rawPnl;
        weekPnl += dayPnl;
        weekTrades += bucket.tradeCount;

        totalPnl += dayPnl;
        totalVoucherSaved += bucket.voucherSaved;
        totalTrades += bucket.tradeCount;
        totalWins += bucket.winCount;

        if (dayPnl > 0) greenDays += 1;
        else if (dayPnl < 0) redDays += 1;
        else flatDays += 1;

        if (
          pnlMode === "real" &&
          dailyTargetUsd > 0 &&
          bucket.realPnl >= dailyTargetUsd
        ) {
          targetHitDays += 1;
        }

        const absDay = Math.abs(dayPnl);
        if (absDay > maxAbs) maxAbs = absDay;

        if (!bestDay || dayPnl > bestDay.pnl) {
          bestDay = { dayNumber: cell.dayNumber, pnl: dayPnl };
        }
        if (!worstDay || dayPnl < worstDay.pnl) {
          worstDay = { dayNumber: cell.dayNumber, pnl: dayPnl };
        }
      }

      builtWeeks.push({
        weekIndex: w / 7 + 1,
        days: rowDays,
        totalPnl: Math.round(weekPnl * 100) / 100,
        tradeCount: weekTrades,
      });
    }

    const activeDays = greenDays + redDays + flatDays;
    const winDayRate =
      greenDays + redDays > 0
        ? Math.round((greenDays / (greenDays + redDays)) * 1000) / 10
        : 0;
    const tradeWinRate =
      totalTrades > 0 ? Math.round((totalWins / totalTrades) * 1000) / 10 : 0;

    return {
      weeks: builtWeeks,
      maxAbsDailyPnl: maxAbs,
      monthStats: {
        totalPnl: Math.round(totalPnl * 100) / 100,
        totalVoucherSaved: Math.round(totalVoucherSaved * 100) / 100,
        totalTrades,
        greenDays,
        redDays,
        activeDays,
        winDayRate,
        tradeWinRate,
        targetHitDays,
        bestDay,
        worstDay,
      },
    };
  }, [viewYear, viewMonth, todayKey, dayBuckets, pnlMode, dailyTargetUsd]);

  const fmtPrimary = (usdVal: number, withPlus = true): string => {
    if (currency === "IDR") {
      return formatIdr(usdVal * safeUsdToIdr, withPlus);
    }
    return fmtUsd(usdVal, withPlus);
  };

  const fmtSecondary = (usdVal: number, withPlus = true): string => {
    if (currency === "IDR") {
      return fmtUsd(usdVal, withPlus);
    }
    return formatIdr(usdVal * safeUsdToIdr, withPlus);
  };

  const fmtCellValue = (usdVal: number): string => {
    if (currency === "IDR") {
      return fmtCompactIdr(usdVal * safeUsdToIdr);
    }
    return fmtCompactUsd(usdVal);
  };

  function handlePrevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleJumpCurrentMonth() {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDateKey(toLocalDateKey(now));
  }

  function getCellSurfaceClass(
    inCurrentMonth: boolean,
    bucket: DayBucket | undefined
  ): string {
    if (!inCurrentMonth) {
      return "border-slate-100 bg-slate-50/70 text-slate-400";
    }
    if (!bucket || bucket.tradeCount === 0) {
      return "border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50";
    }

    const activePnl = pnlMode === "real" ? bucket.realPnl : bucket.rawPnl;
    if (activePnl === 0) {
      return "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200/70";
    }

    const ratio = maxAbsDailyPnl > 0 ? Math.abs(activePnl) / maxAbsDailyPnl : 0;
    if (activePnl > 0) {
      if (ratio >= 0.45) {
        return "border-emerald-300 bg-emerald-100 text-emerald-950 hover:bg-emerald-200/80";
      }
      return "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100/80";
    }

    if (ratio >= 0.45) {
      return "border-red-300 bg-red-100 text-red-950 hover:bg-red-200/80";
    }
    return "border-red-200 bg-red-50 text-red-900 hover:bg-red-100/80";
  }

  const selectedBucket = dayBuckets.get(selectedDateKey);
  const selectedActivePnl = selectedBucket
    ? pnlMode === "real"
      ? selectedBucket.realPnl
      : selectedBucket.rawPnl
    : 0;
  const selectedDateFormatted = useMemo(() => {
    return parseLocalDateKey(selectedDateKey).toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }, [selectedDateKey]);

  const selectedDayStatus = useMemo(() => {
    if (!selectedBucket || selectedBucket.tradeCount === 0) {
      return {
        label: "Belum Ada Trade",
        badgeClass: "bg-slate-100 text-slate-600 ring-slate-500/20",
      };
    }
    if (
      pnlMode === "real" &&
      dailyMaxLossUsd > 0 &&
      selectedBucket.realPnl <= -dailyMaxLossUsd
    ) {
      return {
        label: "Batas Rugi Harian",
        badgeClass: "bg-red-50 text-red-700 ring-red-600/25",
      };
    }
    if (
      pnlMode === "real" &&
      dailyTargetUsd > 0 &&
      selectedBucket.realPnl >= dailyTargetUsd
    ) {
      return {
        label: "Target Harian Tercapai",
        badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-600/25",
      };
    }
    if (selectedActivePnl > 0) {
      return {
        label: "Hari Profit",
        badgeClass: "bg-[#F0FDFA] text-[#0F766E] ring-[#0F766E]/20",
      };
    }
    if (selectedActivePnl < 0) {
      return {
        label: "Hari Rugi",
        badgeClass: "bg-amber-50 text-[#B45309] ring-amber-600/25",
      };
    }
    return {
      label: "Impas ($0)",
      badgeClass: "bg-slate-100 text-slate-700 ring-slate-500/20",
    };
  }, [
    selectedBucket,
    pnlMode,
    dailyMaxLossUsd,
    dailyTargetUsd,
    selectedActivePnl,
  ]);

  const isViewingCurrentMonth =
    todayKey.startsWith(monthPrefix);

  return (
    <div className="space-y-6">
      {/* Hero Monthly Summary Card matching Dompet Target Aesthetic */}
      <section
        aria-label="Ringkasan kalender PnL bulanan"
        className="wallet-hero-surface rounded-2xl p-5 sm:p-6 text-white"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#CCFBF1]">
                <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Kalender PnL Harian</span>
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-teal-100 capitalize">
                {monthLabel}
              </span>
            </div>

            <p className="pt-2 text-xs font-medium text-teal-100/85">
              Total PnL Bulan Ini (
              {pnlMode === "real" ? "Uang Asli" : "Pure Skill"})
            </p>
            <div className="flex flex-wrap items-baseline gap-3">
              <p
                className={`font-display text-3xl sm:text-4xl font-bold tracking-tight tabular-nums ${
                  monthStats.totalPnl > 0
                    ? "text-emerald-200"
                    : monthStats.totalPnl < 0
                      ? "text-rose-200"
                      : "text-white"
                }`}
              >
                {fmtPrimary(monthStats.totalPnl)}
              </p>
              <span className="text-sm font-medium tabular-nums text-teal-100/85">
                ≈ {fmtSecondary(monthStats.totalPnl)}
              </span>
            </div>
          </div>

          {/* Mode & Currency Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Sumber perhitungan PnL kalender"
              className="flex rounded-lg bg-black/20 p-0.5 ring-1 ring-white/15"
            >
              <button
                type="button"
                role="tab"
                aria-selected={pnlMode === "real"}
                onClick={() => setPnlMode("real")}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  pnlMode === "real"
                    ? "bg-white text-[#08332E]"
                    : "text-teal-100 hover:text-white"
                }`}
              >
                Uang Asli ($)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={pnlMode === "raw"}
                onClick={() => setPnlMode("raw")}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  pnlMode === "raw"
                    ? "bg-white text-[#08332E]"
                    : "text-teal-100 hover:text-white"
                }`}
              >
                Pure Skill ($)
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Mata uang tampilan kalender"
              className="flex rounded-lg bg-black/20 p-0.5 ring-1 ring-white/15"
            >
              <button
                type="button"
                role="tab"
                aria-selected={currency === "USD"}
                onClick={() => setCurrency("USD")}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  currency === "USD"
                    ? "bg-white text-[#08332E]"
                    : "text-teal-100 hover:text-white"
                }`}
              >
                USD ($)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={currency === "IDR"}
                onClick={() => setCurrency("IDR")}
                className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  currency === "IDR"
                    ? "bg-white text-[#08332E]"
                    : "text-teal-100 hover:text-white"
                }`}
              >
                IDR (Rp)
              </button>
            </div>
          </div>
        </div>

        {/* 4 Summary Metrics inside Hero */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 lg:grid-cols-4">
          <div className="rounded-xl bg-white/8 px-3.5 py-3">
            <p className="text-[11px] text-teal-100/80">Total PnL Bulan Ini</p>
            <p
              className={`mt-1 font-display text-lg font-bold tabular-nums ${
                monthStats.totalPnl > 0
                  ? "text-emerald-200"
                  : monthStats.totalPnl < 0
                    ? "text-rose-200"
                    : "text-white"
              }`}
            >
              {fmtPrimary(monthStats.totalPnl)}
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75 truncate">
              {monthStats.activeDays} hari aktif trading
            </p>
          </div>

          <div className="rounded-xl bg-white/8 px-3.5 py-3">
            <p className="text-[11px] text-teal-100/80">Hari Profit vs Rugi</p>
            <p className="mt-1 font-display text-lg font-bold tabular-nums text-white">
              <span className="text-emerald-200">
                {monthStats.greenDays} Hijau
              </span>{" "}
              <span className="text-teal-200/60">•</span>{" "}
              <span className="text-rose-200">{monthStats.redDays} Merah</span>
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75">
              Win-Day {monthStats.winDayRate}%
              {pnlMode === "real" && dailyTargetUsd > 0
                ? ` • ${monthStats.targetHitDays} hr target`
                : ""}
            </p>
          </div>

          <div className="rounded-xl bg-white/8 px-3.5 py-3">
            <p className="text-[11px] text-teal-100/80">
              Hari Terbaik &amp; Terburuk
            </p>
            <div className="mt-1 space-y-0.5 text-xs font-semibold tabular-nums">
              <p className="flex items-center gap-1 text-emerald-200 truncate">
                <TrendingUp aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span>
                  {monthStats.bestDay
                    ? `${fmtCellValue(monthStats.bestDay.pnl)} (Tgl ${monthStats.bestDay.dayNumber})`
                    : "—"}
                </span>
              </p>
              <p className="flex items-center gap-1 text-rose-200 truncate">
                <TrendingDown aria-hidden="true" className="h-3 w-3 shrink-0" />
                <span>
                  {monthStats.worstDay && monthStats.worstDay.pnl < 0
                    ? `${fmtCellValue(monthStats.worstDay.pnl)} (Tgl ${monthStats.worstDay.dayNumber})`
                    : "—"}
                </span>
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-white/8 px-3.5 py-3">
            <p className="text-[11px] text-teal-100/80">
              Total Transaksi &amp; Winrate
            </p>
            <p className="mt-1 font-display text-lg font-bold tabular-nums text-white">
              {monthStats.totalTrades} trade
            </p>
            <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75 truncate">
              Winrate {monthStats.tradeWinRate}%
              {monthStats.totalVoucherSaved > 0
                ? ` • Shield +${fmtUsd(monthStats.totalVoucherSaved, false)}`
                : ""}
            </p>
          </div>
        </div>
      </section>

      {/* Main Calendar Grid Card */}
      <section
        aria-label="Grid kalender PnL bulanan"
        className="wallet-card rounded-2xl border border-slate-200 bg-white overflow-hidden"
      >
        {/* Month Navigation Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Bulan sebelumnya"
              className="cursor-pointer inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
            <h2 className="min-w-36 text-center font-display text-sm sm:text-base font-semibold capitalize text-slate-900">
              {monthLabel}
            </h2>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Bulan berikutnya"
              className="cursor-pointer inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!isViewingCurrentMonth ? (
              <button
                type="button"
                onClick={handleJumpCurrentMonth}
                className="cursor-pointer rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA] px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                Bulan Ini
              </button>
            ) : null}
            <span className="text-[11px] text-slate-500">
              Klik tanggal untuk melihat detail trade
            </span>
          </div>
        </div>

        {/* Calendar Grid Content */}
        <div className="p-2.5 sm:p-4 space-y-1.5">
          {/* Header Row: Mon–Sun + Weekly Total (md+) */}
          <div className="grid grid-cols-7 gap-1 md:grid-cols-8 md:gap-2">
            {WEEKDAY_LABELS.map((dayName) => (
              <div
                key={dayName}
                className="py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500"
              >
                {dayName}
              </div>
            ))}
            <div className="hidden md:block py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
              Minggu
            </div>
          </div>

          {/* Week Rows */}
          <div className="space-y-1 md:space-y-2">
            {weeks.map((week) => (
              <div
                key={week.weekIndex}
                className="grid grid-cols-7 gap-1 md:grid-cols-8 md:gap-2"
              >
                {week.days.map((cell) => {
                  const bucket = dayBuckets.get(cell.dateKey);
                  const activePnl = bucket
                    ? pnlMode === "real"
                      ? bucket.realPnl
                      : bucket.rawPnl
                    : 0;
                  const hasTrades = Boolean(bucket && bucket.tradeCount > 0);
                  const isSelected = cell.dateKey === selectedDateKey;
                  const hitTarget =
                    pnlMode === "real" &&
                    hasTrades &&
                    dailyTargetUsd > 0 &&
                    (bucket?.realPnl ?? 0) >= dailyTargetUsd;
                  const hitStop =
                    pnlMode === "real" &&
                    hasTrades &&
                    dailyMaxLossUsd > 0 &&
                    (bucket?.realPnl ?? 0) <= -dailyMaxLossUsd;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => {
                        setSelectedDateKey(cell.dateKey);
                        if (!cell.inCurrentMonth) {
                          const dt = parseLocalDateKey(cell.dateKey);
                          setViewYear(dt.getFullYear());
                          setViewMonth(dt.getMonth());
                        }
                      }}
                      aria-label={`${cell.dateKey}${
                        hasTrades
                          ? `: ${fmtPrimary(activePnl)}, ${bucket?.tradeCount} trade`
                          : ": belum ada trade"
                      }`}
                      aria-pressed={isSelected}
                      className={`cursor-pointer relative flex min-h-14 sm:min-h-20 flex-col justify-between rounded-xl border p-1 sm:p-2 text-left transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${getCellSurfaceClass(
                        cell.inCurrentMonth,
                        bucket
                      )} ${
                        isSelected ? "ring-2 ring-[#0F766E] ring-offset-1" : ""
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-0.5">
                        <span
                          className={`inline-flex items-center justify-center rounded-full text-[10px] sm:text-xs font-semibold tabular-nums ${
                            cell.isToday
                              ? "bg-[#0F766E] px-1.5 py-0.5 text-white"
                              : cell.inCurrentMonth
                                ? "text-slate-700"
                                : "text-slate-400"
                          }`}
                        >
                          {cell.dayNumber}
                        </span>

                        {hitTarget ? (
                          <CheckCircle2
                            aria-hidden="true"
                            className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-emerald-700"
                          />
                        ) : hitStop ? (
                          <ShieldAlert
                            aria-hidden="true"
                            className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-red-700"
                          />
                        ) : null}
                      </div>

                      {hasTrades && bucket ? (
                        <div className="mt-1 min-w-0">
                          <p
                            className={`truncate text-[10px] sm:text-xs font-bold tabular-nums leading-tight ${
                              activePnl > 0
                                ? "text-emerald-800"
                                : activePnl < 0
                                  ? "text-red-800"
                                  : "text-slate-700"
                            }`}
                          >
                            {fmtCellValue(activePnl)}
                          </p>
                          <p className="text-[9px] sm:text-[10px] font-medium tabular-nums text-slate-600/90 leading-tight">
                            <span className="sm:hidden">
                              {bucket.tradeCount}tr
                            </span>
                            <span className="hidden sm:inline">
                              {bucket.tradeCount} trade
                            </span>
                          </p>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-300 select-none">
                          —
                        </span>
                      )}
                    </button>
                  );
                })}

                {/* Desktop Weekly Totals Column */}
                <div
                  className={`hidden md:flex min-h-20 flex-col justify-between rounded-xl border p-2 ${
                    week.tradeCount === 0
                      ? "border-slate-100 bg-slate-50/70 text-slate-400"
                      : week.totalPnl > 0
                        ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                        : week.totalPnl < 0
                          ? "border-red-200 bg-red-50/70 text-red-900"
                          : "border-slate-200 bg-slate-100 text-slate-700"
                  }`}
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                    M{week.weekIndex}
                  </span>
                  {week.tradeCount > 0 ? (
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold tabular-nums leading-tight">
                        {fmtCellValue(week.totalPnl)}
                      </p>
                      <p className="text-[10px] tabular-nums opacity-80 leading-tight">
                        {week.tradeCount} tr
                      </p>
                    </div>
                  ) : (
                    <span className="text-[10px]">—</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Mobile Weekly Totals Summary Strip */}
          {monthStats.totalTrades > 0 ? (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1 md:hidden">
              {weeks.map((week) => (
                <div
                  key={`m-${week.weekIndex}`}
                  className={`shrink-0 rounded-xl border px-3 py-2 text-xs tabular-nums ${
                    week.tradeCount === 0
                      ? "border-slate-100 bg-slate-50 text-slate-400"
                      : week.totalPnl > 0
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : week.totalPnl < 0
                          ? "border-red-200 bg-red-50 text-red-900"
                          : "border-slate-200 bg-slate-100 text-slate-700"
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase opacity-75">
                    Minggu {week.weekIndex}
                  </p>
                  <p className="font-bold">
                    {week.tradeCount > 0 ? fmtCellValue(week.totalPnl) : "—"}
                  </p>
                  <p className="text-[10px] opacity-80">
                    {week.tradeCount} trade
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 px-1 pt-3 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm border border-emerald-300 bg-emerald-100"
                aria-hidden="true"
              />
              <span>Profit</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2
                aria-hidden="true"
                className="h-3.5 w-3.5 text-emerald-700"
              />
              <span>Target Harian Tercapai</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-sm border border-red-300 bg-red-100"
                aria-hidden="true"
              />
              <span>Rugi</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert
                aria-hidden="true"
                className="h-3.5 w-3.5 text-red-700"
              />
              <span>Batas Rugi Harian</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full bg-[#0F766E]"
                aria-hidden="true"
              />
              <span>Hari Ini</span>
            </span>
          </div>
        </div>
      </section>

      {/* Selected Day Drill-Down Panel */}
      <section
        aria-label="Detail transaksi tanggal terpilih"
        className="wallet-card rounded-2xl border border-slate-200 bg-white overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900">
                {selectedDateFormatted}
              </h3>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${selectedDayStatus.badgeClass}`}
              >
                {selectedDayStatus.label}
              </span>
            </div>

            {selectedBucket && selectedBucket.tradeCount > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span
                  className={`rounded-md px-2 py-0.5 font-semibold ring-1 ring-inset ${
                    selectedBucket.realPnl > 0
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                      : selectedBucket.realPnl < 0
                        ? "bg-red-50 text-red-700 ring-red-600/20"
                        : "bg-slate-100 text-slate-700 ring-slate-500/20"
                  }`}
                >
                  Uang Asli: {fmtUsd(selectedBucket.realPnl)} (
                  {formatIdr(selectedBucket.realPnl * safeUsdToIdr, true)})
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                  Pure Skill: {fmtUsd(selectedBucket.rawPnl)}
                </span>
                {selectedBucket.voucherSaved > 0 ? (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-[#B45309] ring-1 ring-inset ring-amber-600/20">
                    Shield Voucher +{fmtUsd(selectedBucket.voucherSaved, false)}
                  </span>
                ) : null}
                <span className="text-slate-500">
                  {selectedBucket.tradeCount} transaksi
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Tidak ada transaksi closed pada tanggal ini.
              </p>
            )}
          </div>

          {onOpenTradeModal ? (
            <button
              type="button"
              onClick={onOpenTradeModal}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
            >
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Catat Trade</span>
            </button>
          ) : null}
        </div>

        {!selectedBucket || selectedBucket.trades.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100">
              <CalendarDays
                aria-hidden="true"
                className="h-5 w-5 text-slate-400"
              />
            </div>
            <p className="mt-3 text-sm font-medium text-slate-800">
              Belum ada transaksi pada tanggal ini
            </p>
            <p className="mt-1 max-w-[36ch] text-xs text-slate-500">
              Pilih tanggal lain yang berwarna di kalender atau catat transaksi
              baru untuk mulai mengisi histori harian.
            </p>
          </div>
        ) : (
          <ul role="list" className="divide-y divide-slate-100">
            {selectedBucket.trades.map((tr) => {
              const acc = accountMap.get(tr.account_id);
              const meta =
                MARGIN_SOURCE_META[tr.margin_source] ?? MARGIN_SOURCE_META.real;
              const realPnl = Number(tr.real_net_pnl) || 0;
              const rawPnl = Number(tr.raw_net_pnl) || 0;
              const saved = Number(tr.voucher_absorbed_loss) || 0;
              const timeStr = new Date(
                tr.closed_at || tr.opened_at
              ).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <li
                  key={tr.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/80 transition-colors duration-150 motion-reduce:transition-none"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="mt-0.5 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold tabular-nums text-slate-600">
                      {timeStr}
                    </span>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: acc?.color || "#0F766E" }}
                            aria-hidden="true"
                          />
                          <span>{acc?.account_label || "CEX"}</span>
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          •
                        </span>
                        <span className="text-xs font-semibold text-slate-900">
                          {tr.symbol}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ring-1 ring-inset ${
                            tr.side === "long"
                              ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                              : "bg-red-50 text-red-700 ring-red-600/20"
                          }`}
                        >
                          {tr.side === "long" ? "LONG" : "SHORT"}{" "}
                          {Number(tr.leverage)}x
                        </span>
                        <span
                          className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </span>
                      </div>

                      {tr.setup_tag || tr.notes ? (
                        <p className="truncate text-[11px] text-slate-500 max-w-xl">
                          {[tr.setup_tag, tr.notes].filter(Boolean).join(" • ")}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-right text-xs tabular-nums ml-auto">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        Pure Skill
                      </p>
                      <p
                        className={`font-medium ${
                          rawPnl > 0
                            ? "text-emerald-700"
                            : rawPnl < 0
                              ? "text-red-700"
                              : "text-slate-600"
                        }`}
                      >
                        {fmtUsd(rawPnl)}
                      </p>
                    </div>

                    {saved > 0 ? (
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-500">
                          Shield
                        </p>
                        <p className="font-medium text-[#B45309]">
                          +{fmtUsd(saved, false)}
                        </p>
                      </div>
                    ) : null}

                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-slate-500">
                        Uang Asli
                      </p>
                      <p
                        className={`font-semibold ${
                          realPnl > 0
                            ? "text-emerald-700"
                            : realPnl < 0
                              ? "text-red-700"
                              : "text-slate-900"
                        }`}
                      >
                        {fmtUsd(realPnl)}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
