"use client";

import { useMemo, useState } from "react";
import { formatIdr } from "@/lib/coingecko";
import { MARGIN_SOURCE_META } from "@/lib/exchanges";
import type {
  CexAccount,
  HabitDefinition,
  HabitSession,
  Trade,
} from "@/lib/types";
import { HabitIconBadge } from "./GoalPocketsWorkspace";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  ShieldAlert,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

export type CalendarFocusMode = "habits" | "all" | "pnl";

interface PnlCalendarProps {
  trades: Trade[];
  accounts: CexAccount[];
  selectedAccountId: string;
  dailyTargetUsd: number;
  dailyMaxLossUsd: number;
  usdToIdr: number;
  onOpenTradeModal?: () => void;
  habits?: HabitDefinition[];
  habitSessions?: HabitSession[];
  defaultCalendarFocus?: CalendarFocusMode;
  onQuickLogHabitDate?: (
    habitId: string,
    dateKey: string,
    minutes: number
  ) => void;
  onDeleteHabitSession?: (sessionId: string) => void;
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

interface DayHabitBucket {
  dateKey: string;
  totalSeconds: number;
  sessionCount: number;
  completedHabitIds: string[];
  secondsByHabit: Record<string, number>;
  sessions: HabitSession[];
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
  weekHabitMinutes: number;
  weekHabitSessions: number;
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

function fmtDurationLabel(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) return `${secs}d`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}d`;
}

export function PnlCalendar({
  trades,
  accounts,
  selectedAccountId,
  dailyTargetUsd,
  dailyMaxLossUsd,
  usdToIdr,
  onOpenTradeModal,
  habits = [],
  habitSessions = [],
  defaultCalendarFocus,
  onQuickLogHabitDate,
  onDeleteHabitSession,
}: PnlCalendarProps) {
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [pnlMode, setPnlMode] = useState<"real" | "raw">("real");
  const [currency, setCurrency] = useState<"USD" | "IDR">("USD");
  const [focusMode, setFocusMode] = useState<CalendarFocusMode>(() => {
    if (defaultCalendarFocus) return defaultCalendarFocus;
    return trades.length === 0 && habits.length > 0 ? "habits" : "all";
  });
  const [selectedDateKey, setSelectedDateKey] = useState(() =>
    toLocalDateKey(new Date())
  );

  const safeUsdToIdr = usdToIdr > 0 ? usdToIdr : 16250;
  const showHabits = focusMode === "habits" || focusMode === "all";
  const showPnl = focusMode === "pnl" || focusMode === "all";

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  const habitDayBuckets = useMemo(() => {
    const map = new Map<string, DayHabitBucket>();
    const habitTargetSecMap = new Map(
      habits.map((h) => [h.id, h.targetMinutes * 60])
    );

    for (const s of habitSessions) {
      if (!s.dateKey) continue;
      const existing = map.get(s.dateKey) ?? {
        dateKey: s.dateKey,
        totalSeconds: 0,
        sessionCount: 0,
        completedHabitIds: [],
        secondsByHabit: {},
        sessions: [],
      };
      existing.totalSeconds += s.durationSeconds;
      existing.sessionCount += 1;
      existing.secondsByHabit[s.habitId] =
        (existing.secondsByHabit[s.habitId] ?? 0) + s.durationSeconds;
      existing.sessions.push(s);
      map.set(s.dateKey, existing);
    }

    for (const bucket of map.values()) {
      const completed: string[] = [];
      for (const [hid, sec] of Object.entries(bucket.secondsByHabit)) {
        const target = habitTargetSecMap.get(hid);
        if (target && sec >= target) {
          completed.push(hid);
        }
      }
      bucket.completedHabitIds = completed;
      bucket.sessions.sort(
        (a, b) =>
          new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
      );
    }

    return map;
  }, [habits, habitSessions]);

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
        inCurrentMonth:
          dt.getMonth() === viewMonth && dt.getFullYear() === viewYear,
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

    // Habit monthly stats
    let totalHabitSeconds = 0;
    let totalHabitSessions = 0;
    let habitActiveDays = 0;
    let allHabitsDoneDays = 0;

    const builtWeeks: CalendarWeekRow[] = [];
    for (let w = 0; w < cells.length; w += 7) {
      const rowDays = cells.slice(w, w + 7);
      let weekPnl = 0;
      let weekTrades = 0;
      let weekHabitSec = 0;
      let weekHabitSess = 0;

      for (const cell of rowDays) {
        if (!cell.inCurrentMonth) continue;

        const hBucket = habitDayBuckets.get(cell.dateKey);
        if (hBucket && hBucket.sessionCount > 0) {
          totalHabitSeconds += hBucket.totalSeconds;
          totalHabitSessions += hBucket.sessionCount;
          weekHabitSec += hBucket.totalSeconds;
          weekHabitSess += hBucket.sessionCount;
          habitActiveDays += 1;
          if (
            habits.length > 0 &&
            hBucket.completedHabitIds.length >= habits.length
          ) {
            allHabitsDoneDays += 1;
          }
        }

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
        weekHabitMinutes: Math.floor(weekHabitSec / 60),
        weekHabitSessions: weekHabitSess,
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
        totalHabitMinutes: Math.floor(totalHabitSeconds / 60),
        totalHabitSessions,
        habitActiveDays,
        allHabitsDoneDays,
      },
    };
  }, [
    viewYear,
    viewMonth,
    todayKey,
    dayBuckets,
    habitDayBuckets,
    habits,
    pnlMode,
    dailyTargetUsd,
  ]);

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
    bucket: DayBucket | undefined,
    hBucket: DayHabitBucket | undefined
  ): string {
    if (!inCurrentMonth) {
      return "border-slate-100 bg-slate-50/70 text-slate-400";
    }

    const hasTrades = showPnl && Boolean(bucket && bucket.tradeCount > 0);
    const hasHabits = showHabits && Boolean(hBucket && hBucket.sessionCount > 0);

    if (hasTrades && bucket) {
      const activePnl = pnlMode === "real" ? bucket.realPnl : bucket.rawPnl;
      if (activePnl === 0) {
        return "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200/70";
      }
      const ratio = maxAbsDailyPnl > 0 ? Math.abs(activePnl) / maxAbsDailyPnl : 0;
      if (activePnl > 0) {
        return ratio >= 0.45
          ? "border-emerald-300 bg-emerald-100 text-emerald-950 hover:bg-emerald-200/80"
          : "border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100/80";
      }
      return ratio >= 0.45
        ? "border-red-300 bg-red-100 text-red-950 hover:bg-red-200/80"
        : "border-red-200 bg-red-50 text-red-900 hover:bg-red-100/80";
    }

    if (hasHabits && hBucket) {
      const allDone =
        habits.length > 0 && hBucket.completedHabitIds.length >= habits.length;
      if (allDone) {
        return "border-teal-300 bg-[#CCFBF1]/70 text-teal-950 hover:bg-[#CCFBF1]";
      }
      if (hBucket.completedHabitIds.length > 0) {
        return "border-teal-200 bg-[#F0FDFA] text-teal-900 hover:bg-[#CCFBF1]/50";
      }
      return "border-amber-200 bg-amber-50/70 text-amber-950 hover:bg-amber-100/70";
    }

    return "border-slate-200/80 bg-white text-slate-700 hover:bg-slate-50";
  }

  const selectedBucket = dayBuckets.get(selectedDateKey);
  const selectedHabitBucket = habitDayBuckets.get(selectedDateKey);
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
    if (focusMode === "habits") {
      if (!selectedHabitBucket || selectedHabitBucket.sessionCount === 0) {
        return {
          label: "Belum Ada Latihan",
          badgeClass: "bg-slate-100 text-slate-600 ring-slate-500/20",
        };
      }
      if (
        habits.length > 0 &&
        selectedHabitBucket.completedHabitIds.length >= habits.length
      ) {
        return {
          label: "Semua Rutinitas Tuntas!",
          badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-600/25",
        };
      }
      return {
        label: `${selectedHabitBucket.completedHabitIds.length}/${habits.length} Rutinitas Selesai`,
        badgeClass: "bg-[#F0FDFA] text-[#0F766E] ring-[#0F766E]/20",
      };
    }

    if (!selectedBucket || selectedBucket.tradeCount === 0) {
      if (selectedHabitBucket && selectedHabitBucket.sessionCount > 0) {
        return {
          label: `${Math.floor(selectedHabitBucket.totalSeconds / 60)}m Latihan Rutin`,
          badgeClass: "bg-[#F0FDFA] text-[#0F766E] ring-[#0F766E]/20",
        };
      }
      return {
        label: "Belum Ada Aktivitas",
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
    focusMode,
    selectedHabitBucket,
    habits,
    selectedBucket,
    pnlMode,
    dailyMaxLossUsd,
    dailyTargetUsd,
    selectedActivePnl,
  ]);

  const isViewingCurrentMonth = todayKey.startsWith(monthPrefix);

  return (
    <div className="space-y-5">
      {/* Compact Header Summary Card */}
      <section
        aria-label="Ringkasan kalender bulanan"
        className="wallet-hero-surface rounded-2xl p-5 sm:p-6 text-white"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#CCFBF1]">
                <CalendarDays aria-hidden="true" className="h-3.5 w-3.5" />
                <span>
                  {focusMode === "habits"
                    ? "Kalender Rutinitas Harian"
                    : focusMode === "pnl"
                      ? "Kalender Trading PnL"
                      : "Kalender Habit & PnL"}
                </span>
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-teal-100 capitalize">
                {monthLabel}
              </span>
            </div>

            {focusMode === "habits" ? (
              <>
                <p className="pt-2 text-xs font-medium text-teal-100/85">
                  Total Latihan Bulan Ini
                </p>
                <div className="flex flex-wrap items-baseline gap-3">
                  <p className="font-display text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-white">
                    {monthStats.totalHabitMinutes} menit
                  </p>
                  <span className="text-sm font-medium tabular-nums text-teal-100/85">
                    • {monthStats.totalHabitSessions} sesi di{" "}
                    {monthStats.habitActiveDays} hari aktif
                  </span>
                </div>
              </>
            ) : (
              <>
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
              </>
            )}
          </div>

          {/* Toggles: Focus Mode + optional PnL toggles */}
          <div className="flex flex-wrap items-center gap-2">
            {habits.length > 0 ? (
              <div
                role="tablist"
                aria-label="Filter tampilan kalender"
                className="flex rounded-lg bg-black/20 p-0.5 ring-1 ring-white/15"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={focusMode === "habits"}
                  onClick={() => setFocusMode("habits")}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    focusMode === "habits"
                      ? "bg-white text-[#08332E]"
                      : "text-teal-100 hover:text-white"
                  }`}
                >
                  Habit Saja
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={focusMode === "all"}
                  onClick={() => setFocusMode("all")}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    focusMode === "all"
                      ? "bg-white text-[#08332E]"
                      : "text-teal-100 hover:text-white"
                  }`}
                >
                  Habit + PnL
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={focusMode === "pnl"}
                  onClick={() => setFocusMode("pnl")}
                  className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    focusMode === "pnl"
                      ? "bg-white text-[#08332E]"
                      : "text-teal-100 hover:text-white"
                  }`}
                >
                  PnL Trading
                </button>
              </div>
            ) : null}

            {showPnl ? (
              <>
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
                    className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      pnlMode === "real"
                        ? "bg-white text-[#08332E]"
                        : "text-teal-100 hover:text-white"
                    }`}
                  >
                    Uang Asli
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={pnlMode === "raw"}
                    onClick={() => setPnlMode("raw")}
                    className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      pnlMode === "raw"
                        ? "bg-white text-[#08332E]"
                        : "text-teal-100 hover:text-white"
                    }`}
                  >
                    Pure Skill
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
                    className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      currency === "USD"
                        ? "bg-white text-[#08332E]"
                        : "text-teal-100 hover:text-white"
                    }`}
                  >
                    $
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={currency === "IDR"}
                    onClick={() => setCurrency("IDR")}
                    className={`cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      currency === "IDR"
                        ? "bg-white text-[#08332E]"
                        : "text-teal-100 hover:text-white"
                    }`}
                  >
                    Rp
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>

        {/* Summary Metrics inside Hero */}
        {focusMode === "habits" ? (
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 lg:grid-cols-4">
            <div className="rounded-xl bg-white/8 px-3.5 py-3">
              <p className="text-[11px] text-teal-100/80">Total Jam Latihan</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-white">
                {(monthStats.totalHabitMinutes / 60).toFixed(1)} jam
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75">
                {monthStats.totalHabitMinutes} menit bulan ini
              </p>
            </div>
            <div className="rounded-xl bg-white/8 px-3.5 py-3">
              <p className="text-[11px] text-teal-100/80">Hari Konsisten</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-emerald-200">
                {monthStats.habitActiveDays} hari
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75">
                {monthStats.totalHabitSessions} total sesi tercatat
              </p>
            </div>
            <div className="rounded-xl bg-white/8 px-3.5 py-3">
              <p className="text-[11px] text-teal-100/80">
                Semua Habit Komplit
              </p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-white">
                {monthStats.allHabitsDoneDays} hari
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75">
                Seluruh target harian tercapai
              </p>
            </div>
            <div className="rounded-xl bg-white/8 px-3.5 py-3">
              <p className="text-[11px] text-teal-100/80">Daftar Rutinitas</p>
              <p className="mt-1 font-display text-lg font-bold tabular-nums text-white">
                {habits.length} habit
              </p>
              <p className="mt-0.5 text-[11px] text-teal-100/75 truncate">
                {habits.map((h) => h.name).join(" • ")}
              </p>
            </div>
          </div>
        ) : (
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
                {monthStats.activeDays} hari trading
              </p>
            </div>

            <div className="rounded-xl bg-white/8 px-3.5 py-3">
              <p className="text-[11px] text-teal-100/80">
                {showHabits ? "Rutinitas Bulan Ini" : "Hari Profit vs Rugi"}
              </p>
              {showHabits ? (
                <>
                  <p className="mt-1 font-display text-lg font-bold tabular-nums text-emerald-200">
                    {monthStats.totalHabitMinutes} menit
                  </p>
                  <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75">
                    {monthStats.habitActiveDays} hari latihan ({monthStats.totalHabitSessions} sesi)
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-1 font-display text-lg font-bold tabular-nums text-white">
                    <span className="text-emerald-200">
                      {monthStats.greenDays} Hijau
                    </span>{" "}
                    <span className="text-teal-200/60">•</span>{" "}
                    <span className="text-rose-200">
                      {monthStats.redDays} Merah
                    </span>
                  </p>
                  <p className="mt-0.5 text-[11px] tabular-nums text-teal-100/75">
                    Win-Day {monthStats.winDayRate}%
                  </p>
                </>
              )}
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
                  <TrendingDown
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0"
                  />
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
        )}
      </section>

      {/* Main Calendar Grid Card */}
      <section
        aria-label="Grid kalender bulanan"
        className="wallet-card rounded-2xl border border-slate-200 bg-white overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Bulan sebelumnya"
              className="cursor-pointer inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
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
              className="cursor-pointer inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            >
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {!isViewingCurrentMonth ? (
              <button
                type="button"
                onClick={handleJumpCurrentMonth}
                className="cursor-pointer rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA] px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]/60"
              >
                Bulan Ini
              </button>
            ) : null}
            <span className="text-[11px] text-slate-500">
              Klik tanggal untuk detail sesi habit / trade
            </span>
          </div>
        </div>

        {/* Calendar Grid Content */}
        <div className="p-2.5 sm:p-4 space-y-1.5">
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

          <div className="space-y-1 md:space-y-2">
            {weeks.map((week) => (
              <div
                key={week.weekIndex}
                className="grid grid-cols-7 gap-1 md:grid-cols-8 md:gap-2"
              >
                {week.days.map((cell) => {
                  const bucket = dayBuckets.get(cell.dateKey);
                  const hBucket = habitDayBuckets.get(cell.dateKey);
                  const activePnl = bucket
                    ? pnlMode === "real"
                      ? bucket.realPnl
                      : bucket.rawPnl
                    : 0;
                  const hasTrades =
                    showPnl && Boolean(bucket && bucket.tradeCount > 0);
                  const hasHabits =
                    showHabits && Boolean(hBucket && hBucket.sessionCount > 0);
                  const isSelected = cell.dateKey === selectedDateKey;
                  const hitTarget =
                    showPnl &&
                    pnlMode === "real" &&
                    hasTrades &&
                    dailyTargetUsd > 0 &&
                    (bucket?.realPnl ?? 0) >= dailyTargetUsd;
                  const hitStop =
                    showPnl &&
                    pnlMode === "real" &&
                    hasTrades &&
                    dailyMaxLossUsd > 0 &&
                    (bucket?.realPnl ?? 0) <= -dailyMaxLossUsd;
                  const allHabitsCompleted =
                    hasHabits &&
                    habits.length > 0 &&
                    (hBucket?.completedHabitIds.length ?? 0) >= habits.length;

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
                      aria-pressed={isSelected}
                      className={`cursor-pointer relative flex min-h-15 sm:min-h-22 flex-col justify-between rounded-xl border p-1 sm:p-2 text-left transition-all duration-150 ${getCellSurfaceClass(
                        cell.inCurrentMonth,
                        bucket,
                        hBucket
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

                        {hitTarget || allHabitsCompleted ? (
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

                      <div className="mt-1 min-w-0 space-y-0.5">
                        {hasHabits && hBucket ? (
                          <div className="min-w-0">
                            {/* Habit dots + minutes */}
                            <div className="flex flex-wrap items-center gap-1">
                              {habits.map((h) => {
                                const hSec =
                                  hBucket.secondsByHabit[h.id] ?? 0;
                                if (hSec <= 0) return null;
                                const hDone = hSec >= h.targetMinutes * 60;
                                return (
                                  <span
                                    key={h.id}
                                    title={`${h.name}: ${Math.floor(hSec / 60)}m`}
                                    className={`inline-block h-2 w-2 rounded-full ${
                                      hDone
                                        ? "ring-1 ring-emerald-700/30"
                                        : "opacity-65"
                                    }`}
                                    style={{
                                      backgroundColor: h.color || "#0F766E",
                                    }}
                                  />
                                );
                              })}
                              <span className="truncate text-[9px] sm:text-[11px] font-bold tabular-nums text-[#0F766E]">
                                {Math.floor(hBucket.totalSeconds / 60)}m
                              </span>
                            </div>
                            {!hasTrades ? (
                              <p className="hidden sm:block truncate text-[9px] font-medium text-slate-600 tabular-nums">
                                {hBucket.completedHabitIds.length}/
                                {habits.length} selesai
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {hasTrades && bucket ? (
                          <div className="min-w-0">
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
                            {!hasHabits ? (
                              <p className="text-[9px] sm:text-[10px] font-medium tabular-nums text-slate-600/90 leading-tight">
                                <span className="sm:hidden">
                                  {bucket.tradeCount}tr
                                </span>
                                <span className="hidden sm:inline">
                                  {bucket.tradeCount} trade
                                </span>
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {!hasHabits && !hasTrades ? (
                          <span className="text-[10px] text-slate-300 select-none">
                            —
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}

                {/* Desktop Weekly Totals Column */}
                <div
                  className={`hidden md:flex min-h-22 flex-col justify-between rounded-xl border p-2 ${
                    focusMode === "habits"
                      ? week.weekHabitSessions > 0
                        ? "border-teal-200 bg-[#F0FDFA] text-teal-900"
                        : "border-slate-100 bg-slate-50/70 text-slate-400"
                      : week.tradeCount === 0 && week.weekHabitSessions === 0
                        ? "border-slate-100 bg-slate-50/70 text-slate-400"
                        : week.totalPnl > 0
                          ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                          : week.totalPnl < 0
                            ? "border-red-200 bg-red-50/70 text-red-900"
                            : "border-teal-200 bg-[#F0FDFA] text-teal-900"
                  }`}
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                    M{week.weekIndex}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    {showHabits && week.weekHabitSessions > 0 ? (
                      <p className="truncate text-[11px] font-bold tabular-nums text-[#0F766E]">
                        {week.weekHabitMinutes}m ({week.weekHabitSessions}s)
                      </p>
                    ) : null}
                    {showPnl && week.tradeCount > 0 ? (
                      <p className="truncate text-xs font-bold tabular-nums leading-tight">
                        {fmtCellValue(week.totalPnl)}
                      </p>
                    ) : null}
                    {(!showHabits || week.weekHabitSessions === 0) &&
                    (!showPnl || week.tradeCount === 0) ? (
                      <span className="text-[10px]">—</span>
                    ) : null}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 px-1 pt-3 text-[11px] text-slate-600">
            {showHabits &&
              habits.map((h) => (
                <span key={h.id} className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: h.color || "#0F766E" }}
                    aria-hidden="true"
                  />
                  <span>
                    {h.name} ({h.targetMinutes}m)
                  </span>
                </span>
              ))}
            {showPnl ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-sm border border-emerald-300 bg-emerald-100"
                    aria-hidden="true"
                  />
                  <span>Profit</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-sm border border-red-300 bg-red-100"
                    aria-hidden="true"
                  />
                  <span>Rugi</span>
                </span>
              </>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2
                aria-hidden="true"
                className="h-3.5 w-3.5 text-emerald-700"
              />
              <span>Target Tuntas</span>
            </span>
          </div>
        </div>
      </section>

      {/* Selected Day Drill-Down Panel */}
      <section
        aria-label="Detail aktivitas tanggal terpilih"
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
          </div>

          {showPnl && onOpenTradeModal && focusMode === "pnl" ? (
            <button
              type="button"
              onClick={onOpenTradeModal}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59]"
            >
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Catat Trade</span>
            </button>
          ) : null}
        </div>

        {/* PART A: Habit Routine Drill-Down for Selected Date */}
        {showHabits && habits.length > 0 ? (
          <div className="border-b border-slate-100 p-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {habits.map((h) => {
                const secDone =
                  selectedHabitBucket?.secondsByHabit[h.id] ?? 0;
                const minDone = Math.floor(secDone / 60);
                const isDone = secDone >= h.targetMinutes * 60;
                const pct = Math.min(
                  100,
                  Math.round(
                    (secDone / Math.max(60, h.targetMinutes * 60)) * 100
                  )
                );

                return (
                  <div
                    key={h.id}
                    className={`rounded-xl border p-3.5 ${
                      isDone
                        ? "border-emerald-200 bg-emerald-50/50"
                        : "border-slate-200 bg-slate-50/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: h.color || "#0F766E" }}
                        >
                          <HabitIconBadge icon={h.icon} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs sm:text-sm font-bold text-slate-900">
                            {h.name}
                          </p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            {minDone} / {h.targetMinutes} menit ({pct}%)
                          </p>
                        </div>
                      </div>

                      {onQuickLogHabitDate ? (
                        <button
                          type="button"
                          onClick={() =>
                            onQuickLogHabitDate(
                              h.id,
                              selectedDateKey,
                              h.targetMinutes
                            )
                          }
                          className="cursor-pointer shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#0F766E]/30 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#0F766E] hover:bg-[#F0FDFA]"
                        >
                          <Plus aria-hidden="true" className="h-3 w-3" />
                          <span>+{h.targetMinutes}m</span>
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Individual sessions recorded on selectedDateKey */}
            {selectedHabitBucket && selectedHabitBucket.sessions.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Riwayat Sesi Tanggal Ini (
                  {selectedHabitBucket.sessions.length} Sesi)
                </p>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50">
                  {selectedHabitBucket.sessions.map((sess, idx) => {
                    const habit = habits.find((h) => h.id === sess.habitId);
                    const timeStr = new Date(sess.startedAt).toLocaleTimeString(
                      "id-ID",
                      {
                        hour: "2-digit",
                        minute: "2-digit",
                      }
                    );
                    const sessionNum =
                      selectedHabitBucket.sessions.length - idx;
                    return (
                      <li
                        key={sess.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-600 ring-1 ring-slate-200">
                            Sesi #{sessionNum}
                          </span>
                          <span className="font-semibold text-slate-900 truncate">
                            {habit?.name ?? "Rutinitas"}
                          </span>
                          <span className="text-slate-400">•</span>
                          <span className="inline-flex items-center gap-1 font-medium tabular-nums text-[#0F766E]">
                            <Clock aria-hidden="true" className="h-3 w-3" />
                            {fmtDurationLabel(sess.durationSeconds)}
                          </span>
                          <span className="hidden sm:inline text-slate-400 tabular-nums">
                            ({timeStr})
                          </span>
                          {sess.note ? (
                            <span className="truncate text-slate-500">
                              — {sess.note}
                            </span>
                          ) : null}
                        </div>

                        {onDeleteHabitSession ? (
                          <button
                            type="button"
                            onClick={() => onDeleteHabitSession(sess.id)}
                            aria-label="Hapus sesi latihan"
                            className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* PART B: Trades List for Selected Date (only shown if showPnl && (focusMode === 'pnl' || trades exist)) */}
        {showPnl &&
        (focusMode === "pnl" ||
          (selectedBucket && selectedBucket.trades.length > 0)) ? (
          !selectedBucket || selectedBucket.trades.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                Belum ada transaksi trading pada tanggal ini
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Transaksi CEX yang sudah closed akan otomatis muncul di sini.
              </p>
            </div>
          ) : (
            <ul role="list" className="divide-y divide-slate-100">
              {selectedBucket.trades.map((tr) => {
                const acc = accountMap.get(tr.account_id);
                const meta =
                  MARGIN_SOURCE_META[tr.margin_source] ??
                  MARGIN_SOURCE_META.real;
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
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/80"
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
                              style={{
                                backgroundColor: acc?.color || "#0F766E",
                              }}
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
          )
        ) : null}
      </section>
    </div>
  );
}
