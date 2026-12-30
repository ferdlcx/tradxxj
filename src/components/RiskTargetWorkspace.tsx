"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_TRADING_PLAN,
  deriveAutoTargets,
  deriveTargetsFromHorizon,
} from "@/lib/pnl";
import type {
  DisciplineCounters,
  GoalPocket,
  GuardrailMode,
  HybridGuardrailConfig,
  TargetPeriodKey,
  TargetPeriodStatus,
  TradingPlan,
} from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
import {
  AlertTriangle,
  Bell,
  BellRing,
  Calculator,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldAlert,
  Sparkles,
  Target,
} from "lucide-react";

function fmtUsd(val: number, withPlus = true): string {
  const sign = val > 0 ? (withPlus ? "+" : "") : val < 0 ? "-" : "";
  return `${sign}$${Math.abs(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtInputNumber(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return "";
  return String(Math.round(val * 100) / 100);
}

function getStatusMeta(status: TargetPeriodStatus, tradeCount: number): {
  label: string;
  badgeClass: string;
  barClass: string;
} {
  switch (status) {
    case "achieved":
      return {
        label: "Target Tercapai",
        badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-600/25",
        barClass: "bg-emerald-600",
      };
    case "almost":
      return {
        label: "Hampir Tercapai",
        badgeClass: "bg-[#F0FDFA] text-[#0F766E] ring-[#0F766E]/30",
        barClass: "bg-[#0F766E]",
      };
    case "on_track":
      return {
        label: "On Track",
        badgeClass: "bg-[#F0FDFA] text-[#0F766E] ring-[#0F766E]/20",
        barClass: "bg-[#0F766E]",
      };
    case "locked_out":
      return {
        label: "Batas Rugi Harian",
        badgeClass: "bg-red-50 text-red-700 ring-red-600/25",
        barClass: "bg-red-600",
      };
    case "deficit":
      return {
        label: "Defisit",
        badgeClass: "bg-amber-50 text-[#B45309] ring-amber-600/25",
        barClass: "bg-[#B45309]",
      };
    case "idle":
    default:
      return {
        label: tradeCount === 0 ? "Belum Mulai" : "Impas ($0)",
        badgeClass: "bg-slate-100 text-slate-600 ring-slate-500/20",
        barClass: "bg-slate-300",
      };
  }
}

const INPUT_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1";

interface DailyRrReminderBannerProps {
  counters: DisciplineCounters;
  notifPermission?: NotificationPermission | "unsupported";
  onRequestNotifPermission?: () => void;
  onOpenDetail?: () => void;
}

export function DailyRrReminderBanner({
  counters,
  notifPermission = "unsupported",
  onRequestNotifPermission,
  onOpenDetail,
}: DailyRrReminderBannerProps) {
  const reminder = counters.dailyRrReminder;

  if (reminder.kind === "none" && counters.realLossStreakCount < 2) {
    return null;
  }

  if (reminder.kind === "none" && counters.realLossStreakCount >= 2) {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-[#B45309]"
      >
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <span className="font-semibold">
            Peringatan Loss Beruntun ({counters.realLossStreakCount}x Uang
            Asli):{" "}
          </span>
          <span>
            Perkecil batas siap rugi ke ${(counters.oneRUsd * 0.5).toFixed(2)}{" "}
            pada posisi berikutnya sampai kembali profit.
          </span>
        </div>
      </div>
    );
  }

  const isDanger = reminder.severity === "danger";
  const isPositive = reminder.severity === "positive";

  const boxClass = isDanger
    ? "border-red-200 bg-red-50 text-red-800"
    : isPositive
      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
      : "border-amber-200 bg-amber-50 text-[#B45309]";

  const Icon = isDanger
    ? ShieldAlert
    : isPositive
      ? BellRing
      : AlertTriangle;

  return (
    <div
      role={isDanger ? "alert" : "status"}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${boxClass}`}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-0.5">
          <p className="font-semibold">{reminder.title}</p>
          <p className="opacity-95">
            {reminder.message} {reminder.actionHint}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {notifPermission === "default" && onRequestNotifPermission ? (
          <button
            type="button"
            onClick={onRequestNotifPermission}
            className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-current/25 bg-white/80 px-2.5 py-1 text-[11px] font-medium hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <Bell aria-hidden="true" className="h-3 w-3" />
            <span>Notif Browser</span>
          </button>
        ) : null}

        {onOpenDetail ? (
          <button
            type="button"
            onClick={onOpenDetail}
            className="cursor-pointer rounded-md border border-current/25 bg-white/80 px-2.5 py-1 text-[11px] font-medium hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            Detail
          </button>
        ) : null}
      </div>
    </div>
  );
}

interface DailyRrReminderModalProps {
  open: boolean;
  counters: DisciplineCounters;
  notifPermission: NotificationPermission | "unsupported";
  onRequestNotifPermission: () => void;
  onAcknowledge: () => void;
  onOpenTargetSettings: () => void;
}

export function DailyRrReminderModal({
  open,
  counters,
  notifPermission,
  onRequestNotifPermission,
  onAcknowledge,
  onOpenTargetSettings,
}: DailyRrReminderModalProps) {
  const reminder = counters.dailyRrReminder;
  const isWeeklyEvent =
    reminder.kind === "weekly_max_loss_exceeded" ||
    reminder.kind === "weekly_target_exceeded" ||
    reminder.kind === "near_weekly_max_loss";
  const isDanger =
    reminder.kind === "max_loss_rr_exceeded" ||
    reminder.kind === "weekly_max_loss_exceeded";
  const isPositive =
    reminder.kind === "target_rr_exceeded" ||
    reminder.kind === "weekly_target_exceeded";

  const modalTitle =
    reminder.kind === "weekly_max_loss_exceeded"
      ? `STOP MINGGU INI! Batas Rugi (-$${counters.weeklyMaxLossUsd.toFixed(2)}) Terlewati`
      : reminder.kind === "weekly_target_exceeded"
        ? `CUKUP MINGGU INI! Target (+$${counters.weeklyTargetUsd.toFixed(2)}) Tercapai!`
        : isDanger
          ? `STOP HARI INI! Batas Rugi (-$${counters.dailyMaxLossUsd.toFixed(2)}) Terlewati`
          : isPositive
            ? `CUKUP HARI INI! Target (+$${counters.dailyTargetUsd.toFixed(2)}) Tercapai!`
            : "Reminder Otomatis Target & Batas Rugi";

  const modalSubtitle = isDanger
    ? isWeeklyEvent
      ? "Pengingat otomatis jurnal untuk istirahat sampai Senin depan & melindungi modal."
      : "Pengingat otomatis jurnal untuk melindungi sisa modal uang asli hari ini."
    : isWeeklyEvent
      ? "Target mingguan sudah terpenuhi — amankan hasil agar tidak balik terkikis overtrade!"
      : "Pengingat otomatis jurnal agar profit harian tidak habis kembali karena overtrading.";

  const periodPnl = isWeeklyEvent ? counters.weekRealPnl : counters.todayRealPnl;
  const periodTrades = isWeeklyEvent
    ? counters.weekTradeCount
    : counters.todayTradeCount;
  const periodLabel = isWeeklyEvent ? "Hasil Minggu Ini" : "Hasil Hari Ini";
  const periodLimitVal = isDanger
    ? isWeeklyEvent
      ? `-$${counters.weeklyMaxLossUsd.toFixed(2)}`
      : `-$${counters.dailyMaxLossUsd.toFixed(2)}`
    : isWeeklyEvent
      ? `+$${counters.weeklyTargetUsd.toFixed(2)}`
      : `+$${counters.dailyTargetUsd.toFixed(2)}`;
  const periodLimitLabel = isDanger
    ? isWeeklyEvent
      ? "Batas Rugi Mingguan"
      : "Batas Rugi Harian"
    : isWeeklyEvent
      ? "Target Mingguan"
      : "Target Harian";
  const periodLimitHint = isDanger
    ? "Sisa aman $0.00"
    : `${isWeeklyEvent ? counters.weeklyProgressPct : counters.dailyProgressPct}% tercapai`;

  return (
    <ModalDialog
      open={open}
      onClose={onAcknowledge}
      title={modalTitle}
      subtitle={modalSubtitle}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {/* Highlight Banner */}
        <div
          className={`flex items-start gap-3 rounded-lg border p-3.5 text-xs ${
            isDanger
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-900"
          }`}
        >
          {isDanger ? (
            <ShieldAlert
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
            />
          ) : (
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            />
          )}
          <div className="space-y-1">
            <p className="font-semibold">{reminder.message}</p>
            <p>{reminder.actionHint}</p>
          </div>
        </div>

        {/* 3-Box Dollar Readout */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-600">{periodLabel}</p>
            <p
              className={`mt-0.5 font-display text-base font-semibold tabular-nums ${
                periodPnl > 0
                  ? "text-emerald-700"
                  : periodPnl < 0
                    ? "text-red-700"
                    : "text-slate-900"
              }`}
            >
              {fmtUsd(periodPnl)}
            </p>
            <p className="text-[11px] tabular-nums text-slate-600">
              {periodTrades} trade
            </p>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-600">{periodLimitLabel}</p>
            <p className="mt-0.5 font-display text-base font-semibold tabular-nums text-slate-900">
              {periodLimitVal}
            </p>
            <p className="text-[11px] tabular-nums text-slate-600">
              {periodLimitHint}
            </p>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-600">Maks Rugi/Trade</p>
            <p className="mt-0.5 font-display text-base font-semibold tabular-nums text-slate-900">
              -${counters.oneRUsd.toFixed(2)}
            </p>
            <p className="text-[11px] tabular-nums text-slate-600">
              Modal ${counters.effectiveCapital.toFixed(0)}
            </p>
          </div>
        </div>

        {/* Optional Browser / PWA Notification Opt-in */}
        {notifPermission === "default" ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs">
            <span className="text-slate-600">
              Aktifkan notifikasi otomatis di HP / browser saat target atau
              batas rugi harian ($) terlewati?
            </span>
            <button
              type="button"
              onClick={onRequestNotifPermission}
              className="cursor-pointer shrink-0 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <Bell aria-hidden="true" className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Aktifkan</span>
            </button>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onAcknowledge();
              onOpenTargetSettings();
            }}
            className="cursor-pointer rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            Atur Target ($)
          </button>
          <button
            type="button"
            onClick={onAcknowledge}
            className="cursor-pointer rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            Siap, Jaga Disiplin Hari Ini
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

function PocketRing({
  pct,
  status,
}: {
  pct: number;
  status: TargetPeriodStatus;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const size = 52;
  const strokeWidth = 5;
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const dashOffset =
    status === "locked_out"
      ? 0
      : status === "deficit"
        ? circ * 0.85
        : circ - (clamped / 100) * circ;

  const strokeColor =
    status === "achieved"
      ? "#059669"
      : status === "locked_out"
        ? "#DC2626"
        : status === "deficit"
          ? "#D97706"
          : status === "idle"
            ? "#CBD5E1"
            : "#0F766E";

  return (
    <div className="relative inline-flex h-13 w-13 shrink-0 items-center justify-center">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#F1F5F9"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          className="transition-all duration-300 motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute text-[10px] font-bold tabular-nums text-slate-800">
        {status === "achieved"
          ? "100%"
          : `${Math.max(0, Math.round(pct))}%`}
      </span>
    </div>
  );
}

interface TargetGuardrailStripProps {
  counters: DisciplineCounters;
  usdToIdr?: number;
  onOpenRiskTab?: () => void;
}

export function TargetGuardrailStrip({
  counters,
  usdToIdr = 16250,
  onOpenRiskTab,
}: TargetGuardrailStripProps) {
  const dailyMeta = getStatusMeta(counters.dailyStatus, counters.todayTradeCount);
  const weeklyMeta = getStatusMeta(counters.weeklyStatus, counters.weekTradeCount);
  const monthlyMeta = getStatusMeta(
    counters.monthlyStatus,
    counters.monthTradeCount
  );

  const dailyBarPct =
    counters.dailyStatus === "locked_out"
      ? 100
      : counters.dailyStatus === "deficit"
        ? Math.max(10, counters.dailyLossUsedPct)
        : Math.max(0, Math.min(100, Math.round(counters.dailyProgressPct)));

  const weekBarPct =
    counters.weeklyStatus === "deficit"
      ? 12
      : Math.max(0, Math.min(100, Math.round(counters.weeklyProgressPct)));

  const monthBarPct =
    counters.monthlyStatus === "deficit"
      ? 12
      : Math.max(0, Math.min(100, Math.round(counters.monthlyProgressPct)));

  const achievedCount = [
    counters.dailyStatus,
    counters.weeklyStatus,
    counters.monthlyStatus,
  ].filter((s) => s === "achieved").length;

  const fmtRp = (usd: number) =>
    `Rp ${Math.round(Math.abs(usd) * usdToIdr).toLocaleString("id-ID")}`;

  const pockets = [
    {
      key: "daily",
      title: "Kantong Harian",
      subtitle: `${counters.todayTradeCount} transaksi hari ini`,
      pnlUsd: counters.todayRealPnl,
      targetUsd: counters.dailyTargetUsd,
      pct: counters.dailyProgressPct,
      barPct: dailyBarPct,
      status: counters.dailyStatus,
      meta: dailyMeta,
      surplusUsd: counters.dailySurplusUsd,
      remainingUsd: counters.dailyRemainingUsd,
      rightHint: `Aman rugi $${counters.dailyBufferRemainingUsd.toFixed(2)}`,
    },
    {
      key: "weekly",
      title: "Kantong Mingguan",
      subtitle: `${counters.weekTradeCount} transaksi minggu ini`,
      pnlUsd: counters.weekRealPnl,
      targetUsd: counters.weeklyTargetUsd,
      pct: counters.weeklyProgressPct,
      barPct: weekBarPct,
      status: counters.weeklyStatus,
      meta: weeklyMeta,
      surplusUsd: counters.weeklySurplusUsd,
      remainingUsd: counters.weeklyRemainingUsd,
      rightHint: counters.isWeeklyLockedOut
        ? "STOP MINGGU INI"
        : counters.weeklyStatus === "achieved"
          ? "Cukup! Stop overtrade"
          : `Aman rugi mgg $${counters.weeklyBufferRemainingUsd.toFixed(2)}`,
    },
    {
      key: "monthly",
      title: "Kantong Bulanan",
      subtitle: `${counters.monthTradeCount} transaksi bulan ini`,
      pnlUsd: counters.monthRealPnl,
      targetUsd: counters.monthlyTargetUsd,
      pct: counters.monthlyProgressPct,
      barPct: monthBarPct,
      status: counters.monthlyStatus,
      meta: monthlyMeta,
      surplusUsd: counters.monthlySurplusUsd,
      remainingUsd: counters.monthlyRemainingUsd,
      rightHint:
        counters.monthlyRemainingUsd > 0
          ? counters.isDailyLockedByWeekly
            ? "Tunggu Senin (Mingguan terkunci)"
            : `~$${counters.monthlyPacePerDayUsd.toFixed(2)}/hr (${counters.monthDaysLeft} hr)`
          : "Kantong penuh!",
    },
  ] as const;

  const isWeeklyLockByLoss =
    counters.dailyWeeklyLockReason === "weekly_loss_breached";
  const modeBadgeLabel =
    counters.guardrailMode === "hybrid"
      ? `Hybrid Momentum • ${counters.activeTradingDaysPerWeek} hr/mgg`
      : counters.guardrailMode === "weekly"
        ? `Fokus Mingguan • ${counters.activeTradingDaysPerWeek} hr/mgg`
        : "Fokus Harian";

  return (
    <section
      aria-label="Kantong dompet target harian, mingguan, dan bulanan"
      className="space-y-3.5"
    >
      {/* Top Pocket Strip Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900">
            <Target aria-hidden="true" className="h-4 w-4 text-[#0F766E]" />
            <span>Kantong Dompet Target</span>
          </span>

          <span className="rounded-full bg-[#0F766E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/20">
            {modeBadgeLabel}
          </span>

          {counters.isSyncedToActivePocket && counters.syncedPocketName ? (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
              Sinkron Kantong: {counters.syncedPocketName}
            </span>
          ) : null}

          {counters.isDailyLockedByWeekly ? (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                isWeeklyLockByLoss
                  ? "bg-red-50 text-red-700 ring-red-600/25"
                  : "bg-emerald-50 text-emerald-800 ring-emerald-600/25"
              }`}
            >
              <Lock aria-hidden="true" className="h-3 w-3" />
              <span>
                {isWeeklyLockByLoss
                  ? "Harian Dikunci • Stop Rugi Mingguan"
                  : "Harian Dikunci • Mingguan Tembus"}
              </span>
            </span>
          ) : (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums ring-1 ring-inset ${
                counters.isDailyLockedOut
                  ? "bg-red-50 text-red-700 ring-red-600/20"
                  : counters.dailyLossUsedPct >= 50
                    ? "bg-amber-50 text-[#B45309] ring-amber-600/20"
                    : "bg-white text-slate-700 ring-slate-200"
              }`}
            >
              Stop Rugi Harian -${counters.dailyMaxLossUsd.toFixed(2)} (Sisa $
              {counters.dailyBufferRemainingUsd.toFixed(2)})
            </span>
          )}

          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium tabular-nums ring-1 ring-inset ${
              counters.isWeeklyLockedOut
                ? "bg-red-50 text-red-700 ring-red-600/20"
                : counters.weeklyLossUsedPct >= 50
                  ? "bg-amber-50 text-[#B45309] ring-amber-600/20"
                  : "bg-white text-slate-700 ring-slate-200"
            }`}
          >
            Stop Rugi Mingguan -${counters.weeklyMaxLossUsd.toFixed(2)} (Sisa $
            {counters.weeklyBufferRemainingUsd.toFixed(2)})
          </span>

          {achievedCount > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
              <span>{achievedCount}/3 Kantong Penuh</span>
            </span>
          ) : null}
        </div>

        {onOpenRiskTab ? (
          <button
            type="button"
            onClick={onOpenRiskTab}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] shadow-2xs"
          >
            <Calculator aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Ubah Target Dompet ($)</span>
          </button>
        ) : null}
      </div>

      {/* 3 Visual Target Wallet Pocket Cards */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
        {pockets.map((p) => {
          if (p.key === "daily" && counters.isDailyLockedByWeekly) {
            const isLoss = isWeeklyLockByLoss;
            return (
              <article
                key={p.key}
                className={`pocket-card rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  isLoss
                    ? "border-red-200 bg-red-50/45"
                    : "border-emerald-200 bg-emerald-50/45"
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-sm font-semibold text-slate-900">
                        Kantong Harian
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${
                          isLoss
                            ? "bg-red-100 text-red-700 ring-red-600/25"
                            : "bg-emerald-100 text-emerald-800 ring-emerald-600/25"
                        }`}
                      >
                        <Lock aria-hidden="true" className="h-2.5 w-2.5" />
                        <span>
                          {isLoss ? "Terkunci • Stop" : "Terkunci • Libur"}
                        </span>
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      {isLoss
                        ? "Batas rugi mingguan terlewati — wajib berhenti"
                        : "Target mingguan sudah tembus — libur trade dulu"}
                    </p>

                    <div className="mt-2.5 tabular-nums">
                      <p
                        className={`font-display text-xl font-bold tracking-tight ${
                          isLoss ? "text-red-700" : "text-emerald-800"
                        }`}
                      >
                        {isLoss ? "Terkunci (Stop)" : "Terkunci (Cukup!)"}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {isLoss
                          ? `Mingguan ${fmtUsd(counters.weekRealPnl)} • Buka Senin (${counters.weekDaysLeft} hr)`
                          : `Mingguan ${fmtUsd(counters.weekRealPnl)} (Surplus +$${counters.weeklySurplusUsd.toFixed(2)}) • Buka Senin (${counters.weekDaysLeft} hr)`}
                      </p>
                    </div>
                  </div>

                  <div
                    className={`relative inline-flex h-13 w-13 shrink-0 items-center justify-center rounded-full border-4 ${
                      isLoss
                        ? "border-red-500 bg-white text-red-700"
                        : "border-emerald-600 bg-white text-emerald-700"
                    }`}
                    aria-hidden="true"
                  >
                    <Lock className="h-4 w-4" />
                  </div>
                </div>

                <div className="space-y-2">
                  <div
                    className="h-2 w-full overflow-hidden rounded-full bg-white/80"
                    role="progressbar"
                    aria-valuenow={100}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Kantong Harian terkunci otomatis"
                  >
                    <div
                      className={`h-full w-full rounded-full ${
                        isLoss ? "bg-red-600" : "bg-emerald-600"
                      }`}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span
                      className={`font-semibold ${
                        isLoss ? "text-red-700" : "text-emerald-800"
                      }`}
                    >
                      Jatah harian dikunci otomatis
                    </span>
                    <span className="text-slate-600">
                      {isLoss ? "Lindungi modal" : "Anti-overtrade"}
                    </span>
                  </div>
                </div>
              </article>
            );
          }

          return (
            <article
              key={p.key}
              className={`pocket-card rounded-2xl border bg-white p-4 flex flex-col justify-between gap-3 ${
                p.status === "achieved"
                  ? "border-emerald-200"
                  : p.status === "locked_out"
                    ? "border-red-200"
                    : "border-slate-200/90"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="font-display text-sm font-semibold text-slate-900">
                      {p.title}
                    </h3>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${p.meta.badgeClass}`}
                    >
                      {p.meta.label}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {p.subtitle}
                  </p>
                  {p.key === "daily" &&
                  counters.todayTradeCount === 0 &&
                  counters.weekTradeCount > 0 ? (
                    <p className="mt-0.5 text-[10px] text-[#0F766E]">
                      Trade tanggal kemarin otomatis masuk Kantong Mingguan &amp;
                      Kantong Target
                    </p>
                  ) : null}

                  <div className="mt-2.5 tabular-nums">
                    <p className="font-display text-xl font-bold tracking-tight">
                      <span
                        className={
                          p.pnlUsd > 0
                            ? "text-emerald-700"
                            : p.pnlUsd < 0
                              ? "text-red-700"
                              : "text-slate-900"
                        }
                      >
                        {fmtUsd(p.pnlUsd)}
                      </span>{" "}
                      <span className="text-xs font-medium text-slate-400">
                        / ${p.targetUsd.toFixed(2)}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Target ≈ {fmtRp(p.targetUsd)}
                    </p>
                  </div>
                </div>

                <PocketRing pct={p.pct} status={p.status} />
              </div>

              <div className="space-y-2">
                <div
                  className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-valuenow={Math.max(0, Math.min(100, Math.round(p.pct)))}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Progres ${p.title} ${p.pct}%`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 motion-reduce:transition-none ${p.meta.barClass}`}
                    style={{ width: `${p.barPct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-slate-600">
                  {p.status === "achieved" ? (
                    <span className="font-semibold text-emerald-700">
                      Penuh! Surplus +{fmtUsd(p.surplusUsd, false)}
                    </span>
                  ) : (
                    <span className="font-medium text-slate-700">
                      Kurang {fmtUsd(p.remainingUsd, false)} lagi
                    </span>
                  )}
                  <span className="text-slate-500">{p.rightHint}</span>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

interface RiskTargetFullViewProps {
  counters: DisciplineCounters;
  initialPlan: TradingPlan | null;
  guardrailConfig?: HybridGuardrailConfig;
  activePocket?: GoalPocket | null;
  onSaveGuardrailConfig?: (next: HybridGuardrailConfig) => Promise<void>;
  onPlanSaved: (msg: string) => void;
}

export function RiskTargetFullView({
  counters,
  initialPlan,
  guardrailConfig,
  activePocket = null,
  onSaveGuardrailConfig,
  onPlanSaved,
}: RiskTargetFullViewProps) {
  const plan = initialPlan ?? DEFAULT_TRADING_PLAN;

  // Hybrid Momentum Guardrail state
  const [guardrailMode, setGuardrailMode] = useState<GuardrailMode>(
    guardrailConfig?.mode ?? counters.guardrailMode ?? "hybrid"
  );
  const [targetHorizonDaysInput, setTargetHorizonDaysInput] = useState(
    String(guardrailConfig?.targetHorizonDays ?? counters.targetHorizonDays ?? 30)
  );
  const [activeDaysPerWeek, setActiveDaysPerWeek] = useState<number>(
    guardrailConfig?.activeTradingDaysPerWeek ??
      counters.activeTradingDaysPerWeek ??
      4
  );
  const [autoSyncPocket, setAutoSyncPocket] = useState<boolean>(
    guardrailConfig?.autoSyncActivePocket !== false
  );

  // Always default to Dollar ($ USDT) view first as preferred by user
  const initialDailyUsd = counters.dailyTargetUsd > 0 ? counters.dailyTargetUsd : 4;
  const initialWeeklyUsd =
    counters.weeklyTargetUsd > 0 ? counters.weeklyTargetUsd : 28;
  const initialMonthlyUsd =
    counters.monthlyTargetUsd > 0 ? counters.monthlyTargetUsd : 120;

  // Plan editor state — 100% Dollar-first
  const [baseCapOverride, setBaseCapOverride] = useState(
    plan.base_capital_override !== null && plan.base_capital_override !== undefined
      ? String(plan.base_capital_override)
      : ""
  );
  const [maxLossPerTradeUsdInput, setMaxLossPerTradeUsdInput] = useState(
    fmtInputNumber(counters.oneRUsd > 0 ? counters.oneRUsd : 2)
  );
  const [maxLossDailyUsdInput, setMaxLossDailyUsdInput] = useState(
    fmtInputNumber(counters.dailyMaxLossUsd > 0 ? counters.dailyMaxLossUsd : 5)
  );
  const [maxLossWeeklyUsdInput, setMaxLossWeeklyUsdInput] = useState(
    fmtInputNumber(
      guardrailConfig?.weeklyMaxLossUsd ??
        (counters.weeklyMaxLossUsd > 0 ? counters.weeklyMaxLossUsd : 12.5)
    )
  );

  // Auto-synced Target Unit ($ USDT default, optional % Modal) & 3 linked inputs
  const [targetUnit, setTargetUnit] = useState<"usd" | "pct">("usd");
  const [activePeriodSource, setActivePeriodSource] =
    useState<TargetPeriodKey>("weekly");
  const [dailyTargetInput, setDailyTargetInput] = useState(
    fmtInputNumber(initialDailyUsd)
  );
  const [weeklyTargetInput, setWeeklyTargetInput] = useState(
    fmtInputNumber(initialWeeklyUsd)
  );
  const [monthlyTargetInput, setMonthlyTargetInput] = useState(
    fmtInputNumber(initialMonthlyUsd)
  );

  const [makerFeePct, setMakerFeePct] = useState(String(plan.maker_fee_pct));
  const [takerFeePct, setTakerFeePct] = useState(String(plan.taker_fee_pct));
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);

  // Interactive Dollar ($) Futures Position Size & Anti-Fee Calculator state
  const [calcMode, setCalcMode] = useState<"pct" | "price">("pct");
  const [calcRiskUsd, setCalcRiskUsd] = useState(
    fmtInputNumber(counters.oneRUsd > 0 ? counters.oneRUsd : 2)
  );
  const [slDistancePct, setSlDistancePct] = useState("2.0");
  const [targetProfitUsd, setTargetProfitUsd] = useState(
    fmtInputNumber((counters.oneRUsd > 0 ? counters.oneRUsd : 2) * 2)
  );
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

  const liveMaxLossPerTradeUsd = Math.max(
    0.1,
    Number(maxLossPerTradeUsdInput) || counters.oneRUsd || 2
  );
  const liveMaxLossDailyUsd = Math.max(
    liveMaxLossPerTradeUsd * 0.5,
    Number(maxLossDailyUsdInput) || liveMaxLossPerTradeUsd * 2
  );
  const liveMaxLossWeeklyUsd = Math.max(
    liveMaxLossDailyUsd,
    Number(maxLossWeeklyUsdInput) || liveMaxLossDailyUsd * 2.5
  );
  const liveHorizonDays = Math.max(
    1,
    Math.min(365, Math.round(Number(targetHorizonDaysInput) || 30))
  );

  // Handle typing into ANY ONE of Harian / Mingguan / Bulanan -> auto-calculate using pure 7d/30d calendar math
  function handleTargetInputChange(
    source: TargetPeriodKey,
    rawText: string,
    daysOverride?: number,
    isManualEdit = true
  ) {
    if (isManualEdit) {
      setAutoSyncPocket(false);
    }
    setActivePeriodSource(source);
    const parsed = Number(rawText);
    const validNum =
      rawText.trim() !== "" && Number.isFinite(parsed) && parsed > 0
        ? parsed
        : 0;
    const derived = deriveAutoTargets(
      source,
      validNum,
      daysOverride ?? activeDaysPerWeek
    );

    if (source === "daily") {
      setDailyTargetInput(rawText);
      setWeeklyTargetInput(validNum > 0 ? fmtInputNumber(derived.weekly) : "");
      setMonthlyTargetInput(validNum > 0 ? fmtInputNumber(derived.monthly) : "");
    } else if (source === "weekly") {
      setWeeklyTargetInput(rawText);
      setDailyTargetInput(validNum > 0 ? fmtInputNumber(derived.daily) : "");
      setMonthlyTargetInput(validNum > 0 ? fmtInputNumber(derived.monthly) : "");
    } else {
      setMonthlyTargetInput(rawText);
      setDailyTargetInput(validNum > 0 ? fmtInputNumber(derived.daily) : "");
      setWeeklyTargetInput(validNum > 0 ? fmtInputNumber(derived.weekly) : "");
    }
  }

  function handleActiveDaysChange(nextDays: number) {
    setActiveDaysPerWeek(nextDays);
  }

  function handleSyncActivePocket(daysOverride?: number) {
    if (!activePocket) return;
    const nextHorizon =
      daysOverride ??
      (activePocket.targetDays && activePocket.targetDays > 0
        ? activePocket.targetDays
        : liveHorizonDays);
    const res = deriveTargetsFromHorizon(
      activePocket.targetUsd,
      nextHorizon,
      activeDaysPerWeek
    );
    setAutoSyncPocket(true);
    setTargetUnit("usd");
    setTargetHorizonDaysInput(String(nextHorizon));
    setActivePeriodSource("weekly");
    setDailyTargetInput(fmtInputNumber(res.daily));
    setWeeklyTargetInput(fmtInputNumber(res.weekly));
    setMonthlyTargetInput(fmtInputNumber(res.monthly));
    setMaxLossPerTradeUsdInput(fmtInputNumber(res.recommendedMaxLossPerTrade));
    setCalcRiskUsd(fmtInputNumber(res.recommendedMaxLossPerTrade));
    setMaxLossDailyUsdInput(fmtInputNumber(res.recommendedDailyMaxLoss));
    setMaxLossWeeklyUsdInput(fmtInputNumber(res.recommendedWeeklyMaxLoss));
  }

  function handleApplyHorizonDays(nextDays: number) {
    setTargetHorizonDaysInput(String(nextDays));
    if (activePocket) {
      const res = deriveTargetsFromHorizon(
        activePocket.targetUsd,
        nextDays,
        activeDaysPerWeek
      );
      setAutoSyncPocket(true);
      setTargetUnit("usd");
      setActivePeriodSource("weekly");
      setDailyTargetInput(fmtInputNumber(res.daily));
      setWeeklyTargetInput(fmtInputNumber(res.weekly));
      setMonthlyTargetInput(fmtInputNumber(res.monthly));
    }
  }

  function handleApplyMomentumSafeLimits() {
    const weeklyVal =
      liveResolvedTargets.weeklyUsd > 0 ? liveResolvedTargets.weeklyUsd : 28;
    const recWeeklyLoss = Math.round(Math.max(3, weeklyVal * 0.5) * 100) / 100;
    const recDailyLoss =
      Math.round(Math.max(1.5, recWeeklyLoss * 0.4) * 100) / 100;
    const recTradeLoss =
      Math.round(Math.max(1, recDailyLoss * 0.5) * 100) / 100;
    setMaxLossPerTradeUsdInput(fmtInputNumber(recTradeLoss));
    setCalcRiskUsd(fmtInputNumber(recTradeLoss));
    setMaxLossDailyUsdInput(fmtInputNumber(recDailyLoss));
    setMaxLossWeeklyUsdInput(fmtInputNumber(recWeeklyLoss));
  }

  // Switch between Nominal ($ USDT) and Persentase (% Modal)
  function handleSwitchTargetUnit(nextUnit: "usd" | "pct") {
    if (nextUnit === targetUnit) return;
    const currentRaw =
      activePeriodSource === "daily"
        ? Number(dailyTargetInput) || 0
        : activePeriodSource === "weekly"
          ? Number(weeklyTargetInput) || 0
          : Number(monthlyTargetInput) || 0;

    let converted = 0;
    if (nextUnit === "usd") {
      converted = (currentRaw / 100) * liveCapital;
    } else {
      converted = liveCapital > 0 ? (currentRaw / liveCapital) * 100 : 0;
    }

    const derived = deriveAutoTargets(
      activePeriodSource,
      converted,
      activeDaysPerWeek
    );
    setTargetUnit(nextUnit);
    setDailyTargetInput(converted > 0 ? fmtInputNumber(derived.daily) : "");
    setWeeklyTargetInput(converted > 0 ? fmtInputNumber(derived.weekly) : "");
    setMonthlyTargetInput(converted > 0 ? fmtInputNumber(derived.monthly) : "");
  }

  function handleApplyWeeklyPreset(weeklyUsdVal: number) {
    setAutoSyncPocket(false);
    setTargetUnit("usd");
    setActivePeriodSource("weekly");
    const derived = deriveAutoTargets("weekly", weeklyUsdVal);
    setDailyTargetInput(fmtInputNumber(derived.daily));
    setWeeklyTargetInput(fmtInputNumber(derived.weekly));
    setMonthlyTargetInput(fmtInputNumber(derived.monthly));
  }

  // Live full-precision targets from activePeriodSource
  const liveResolvedTargets = (() => {
    const activeVal =
      activePeriodSource === "daily"
        ? Number(dailyTargetInput) || 0
        : activePeriodSource === "weekly"
          ? Number(weeklyTargetInput) || 0
          : Number(monthlyTargetInput) || 0;

    const derived = deriveAutoTargets(
      activePeriodSource,
      activeVal,
      activeDaysPerWeek
    );

    if (targetUnit === "usd") {
      const cap = liveCapital > 0 ? liveCapital : 1;
      return {
        dailyUsd: derived.daily,
        weeklyUsd: derived.weekly,
        monthlyUsd: derived.monthly,
        dailyPct: (derived.daily / cap) * 100,
        weeklyPct: (derived.weekly / cap) * 100,
        monthlyPct: (derived.monthly / cap) * 100,
      };
    }

    return {
      dailyPct: derived.daily,
      weeklyPct: derived.weekly,
      monthlyPct: derived.monthly,
      dailyUsd: (derived.daily / 100) * liveCapital,
      weeklyUsd: (derived.weekly / 100) * liveCapital,
      monthlyUsd: (derived.monthly / 100) * liveCapital,
    };
  })();

  const sizingResult = useMemo(() => {
    const riskBudgetUsd = Math.max(0.1, Number(calcRiskUsd) || liveMaxLossPerTradeUsd);
    const lev = Math.max(1, Number(calcLeverage) || 20);
    const feeRatePct =
      orderExecution === "maker"
        ? Number(makerFeePct) || 0.02
        : Number(takerFeePct) || 0.055;

    let slPct = Math.max(0.05, Number(slDistancePct) || 2);
    let grossTargetUsd = Math.max(0.1, Number(targetProfitUsd) || riskBudgetUsd * 2);
    let qtyCoin: number | null = null;

    if (calcMode === "price") {
      const ep = Number(entryPrice) || 0;
      const sp = Number(stopPrice) || 0;
      const tp = Number(tpPrice) || 0;
      if (ep > 0 && sp > 0 && ep !== sp) {
        slPct = (Math.abs(ep - sp) / ep) * 100;
        const notionalTmp = slPct > 0 ? riskBudgetUsd / (slPct / 100) : 0;
        if (tp > 0) {
          const rewardPct = Math.abs(tp - ep) / ep;
          grossTargetUsd = notionalTmp * rewardPct;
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

    const netWinAfterFeeUsd = grossTargetUsd - roundTripFeeUsd;
    const netLossAfterFeeUsd = riskBudgetUsd + roundTripFeeUsd;

    const warnings: string[] = [];
    if (marginRequiredUsd > liveCapital) {
      warnings.push(
        `Margin yang dibutuhkan ($${marginRequiredUsd.toFixed(2)}) melebihi modal ($${liveCapital.toFixed(2)}). Naikkan leverage atau perlebar jarak Stop Loss.`
      );
    }
    if (feeShareOfRiskPct > 20) {
      warnings.push(
        `Jebakan Fee: Estimasi fee buka-tutup ($${roundTripFeeUsd.toFixed(2)}) memakan ${feeShareOfRiskPct.toFixed(0)}% dari batas rugi! Gunakan Limit Order (Maker) atau hindari SL terlalu sempit.`
      );
    }
    if (notionalUsd > 0 && notionalUsd < 5.5) {
      warnings.push(
        `Ukuran posisi ($${notionalUsd.toFixed(2)}) di bawah batas minimum mayoritas kontrak futures CEX (~$5).`
      );
    }

    return {
      riskBudgetUsd,
      slPct,
      notionalUsd,
      marginRequiredUsd,
      qtyCoin,
      roundTripFeeUsd,
      netWinAfterFeeUsd,
      netLossAfterFeeUsd,
      warnings,
    };
  }, [
    calcMode,
    calcRiskUsd,
    liveMaxLossPerTradeUsd,
    liveCapital,
    slDistancePct,
    targetProfitUsd,
    entryPrice,
    stopPrice,
    tpPrice,
    calcLeverage,
    orderExecution,
    makerFeePct,
    takerFeePct,
  ]);

  // Non-Compounding (Flat Base Capital) Harvest Projection Table (Profit -> Kantong Target)
  const compoundingRows = useMemo(() => {
    const weeklyUsd = Math.max(0, liveResolvedTargets.weeklyUsd || 0);
    const checkpoints = [1, 2, 4, 8, 12];
    return checkpoints.map((wk) => {
      return {
        week: wk,
        capital: liveCapital, // Flat modal — never compounded
        gain: weeklyUsd * wk, // Linear harvested profit into Kantong Target
        tradeLossCap: liveMaxLossPerTradeUsd, // Flat risk per trade
      };
    });
  }, [liveCapital, liveResolvedTargets.weeklyUsd, liveMaxLossPerTradeUsd]);

  async function handleSavePlan(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedOk(false);
    try {
      const cap = liveCapital > 0 ? liveCapital : 50;
      const computedRiskPct =
        Math.round(((liveMaxLossPerTradeUsd / cap) * 100) * 10000) / 10000;
      const computedDailyMaxMultiplier =
        Math.round((liveMaxLossDailyUsd / liveMaxLossPerTradeUsd) * 10000) /
        10000;

      const weeklyPctPayload =
        Math.round((liveResolvedTargets.weeklyPct || 10.5) * 10000) / 10000;
      const monthlyPctPayload =
        Math.round((liveResolvedTargets.monthlyPct || 45) * 10000) / 10000;

      const weeklyUsdPayload =
        targetUnit === "usd" && liveResolvedTargets.weeklyUsd > 0
          ? Math.round(liveResolvedTargets.weeklyUsd * 100) / 100
          : null;
      const monthlyUsdPayload =
        targetUnit === "usd" && liveResolvedTargets.monthlyUsd > 0
          ? Math.round(liveResolvedTargets.monthlyUsd * 100) / 100
          : null;

      const res = await fetch("/api/plan", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          baseCapitalOverride: baseCapOverride.trim() || null,
          riskPerTradePct: computedRiskPct,
          dailyMaxLossR: computedDailyMaxMultiplier,
          weeklyTargetPct: weeklyPctPayload,
          monthlyTargetPct: monthlyPctPayload,
          weeklyTargetUsdOverride: weeklyUsdPayload,
          monthlyTargetUsdOverride: monthlyUsdPayload,
          makerFeePct: Number(makerFeePct) || 0.02,
          takerFeePct: Number(takerFeePct) || 0.055,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan rencana target");
      }

      if (onSaveGuardrailConfig) {
        await onSaveGuardrailConfig({
          mode: guardrailMode,
          targetHorizonDays: liveHorizonDays,
          activeTradingDaysPerWeek: activeDaysPerWeek,
          weeklyMaxLossUsd: Math.round(liveMaxLossWeeklyUsd * 100) / 100,
          autoSyncActivePocket: autoSyncPocket,
        });
      }

      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
      const modeName =
        guardrailMode === "hybrid"
          ? "Hybrid Momentum"
          : guardrailMode === "weekly"
            ? "Fokus Mingguan"
            : "Fokus Harian";
      onPlanSaved(
        `Mode ${modeName} tersimpan (${activeDaysPerWeek} hr/mgg): Harian +$${liveResolvedTargets.dailyUsd.toFixed(2)} • Mingguan +$${liveResolvedTargets.weeklyUsd.toFixed(2)} • Stop Rugi Harian -$${liveMaxLossDailyUsd.toFixed(2)} • Mingguan -$${liveMaxLossWeeklyUsd.toFixed(2)}.`
      );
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
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[0.98fr_1.02fr]">
        {/* Left / First: Auto-Calculated Dollar Target (Bulanan <-> Mingguan <-> Harian) & Dollar Loss Limits */}
        <section
          aria-label="Konfigurasi target otomatis dan batas rugi dalam dolar"
          className="rounded-lg border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Target Otomatis &amp; Batas Rugi ($ USDT)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Masukkan salah satu saja (Bulanan, Mingguan, atau Harian) —
                sisanya dihitung otomatis dalam Dolar ($).
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-sm bg-[#F0FDFA] px-2 py-0.5 text-[11px] font-medium text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/20">
              <Sparkles aria-hidden="true" className="h-3 w-3" />
              <span>Auto-Hitung ($)</span>
            </span>
          </div>

          <form onSubmit={handleSavePlan} className="mt-4 space-y-4">
            {/* Hybrid Momentum Mode & Target Horizon Card */}
            <div className="rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA]/65 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900">
                    Mode Trading &amp; Horizon Target (Momentum)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Hybrid mencegah overtrade saat profit cukup harian maupun
                    mingguan.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleApplyMomentumSafeLimits}
                  className="cursor-pointer rounded-md border border-[#0F766E]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] hover:bg-[#F0FDFA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  Rekomendasi Batas Rugi
                </button>
              </div>

              {/* 3 Mode Picker */}
              <div
                role="tablist"
                aria-label="Pilih mode reminder target"
                className="grid grid-cols-3 gap-1.5"
              >
                {(
                  [
                    {
                      id: "hybrid" as const,
                      label: "Hybrid (Rekomendasi)",
                      sub: "Rem harian & mingguan",
                    },
                    {
                      id: "weekly" as const,
                      label: "Mingguan",
                      sub: "Fleksibel momentum",
                    },
                    {
                      id: "daily" as const,
                      label: "Harian",
                      sub: "Disiplin per hari",
                    },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={guardrailMode === m.id}
                    onClick={() => setGuardrailMode(m.id)}
                    className={`cursor-pointer rounded-md border px-2 py-2 text-left transition-colors ${
                      guardrailMode === m.id
                        ? "border-[#0F766E] bg-[#0F766E] text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span className="block text-[11px] font-semibold leading-tight">
                      {m.label}
                    </span>
                    <span
                      className={`block mt-0.5 text-[10px] leading-tight ${
                        guardrailMode === m.id
                          ? "text-teal-100"
                          : "text-slate-500"
                      }`}
                    >
                      {m.sub}
                    </span>
                  </button>
                ))}
              </div>

              {/* Auto-Sync Active Pocket vs Custom Manual Target Toggle */}
              {activePocket ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#0F766E]/20 bg-white px-2.5 py-2 text-[11px]">
                  <span className="text-slate-700">
                    Sumber angka target:{" "}
                    <strong className="text-slate-900">
                      {autoSyncPocket
                        ? `Otomatis Ikuti "${activePocket.name}"`
                        : "Custom Manual ($)"}
                    </strong>
                  </span>
                  <div className="inline-flex rounded-md bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => handleSyncActivePocket()}
                      className={`cursor-pointer rounded px-2 py-0.5 font-semibold transition-colors ${
                        autoSyncPocket
                          ? "bg-[#0F766E] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Otomatis Kantong
                    </button>
                    <button
                      type="button"
                      onClick={() => setAutoSyncPocket(false)}
                      className={`cursor-pointer rounded px-2 py-0.5 font-semibold transition-colors ${
                        !autoSyncPocket
                          ? "bg-slate-900 text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Custom Manual ($)
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Target Horizon Days + Active Momentum Days/Week */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <label
                      htmlFor="plan-horizon-days"
                      className="text-[11px] font-semibold text-slate-800"
                    >
                      Target Berapa Hari?
                    </label>
                    <div className="flex items-center gap-1">
                      {[7, 14, 25, 30].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => handleApplyHorizonDays(d)}
                          className={`cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            liveHorizonDays === d
                              ? "bg-[#0F766E] text-white"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {d}h
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="plan-horizon-days"
                      type="number"
                      min="1"
                      max="365"
                      value={targetHorizonDaysInput}
                      onChange={(e) => setTargetHorizonDaysInput(e.target.value)}
                      className={`${INPUT_CLASS} py-1.5 font-semibold tabular-nums`}
                    />
                    {activePocket ? (
                      <button
                        type="button"
                        onClick={() => handleSyncActivePocket()}
                        className="cursor-pointer shrink-0 rounded-md bg-[#F0FDFA] px-2 py-1.5 text-[10px] font-semibold text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/25 hover:bg-teal-100/70"
                      >
                        Ikuti {activePocket.name}
                      </button>
                    ) : null}
                  </div>
                  {activePocket ? (
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      Kantong aktif: {activePocket.name} ($
                      {activePocket.targetUsd.toFixed(2)} /{" "}
                      {activePocket.targetDays ?? 30} hr)
                    </p>
                  ) : null}
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-2.5 space-y-1.5">
                  <span className="block text-[11px] font-semibold text-slate-800">
                    Hari Aktif Momentum / Minggu
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {[3, 4, 5, 7].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleActiveDaysChange(d)}
                        className={`cursor-pointer rounded-md border py-1.5 text-xs font-semibold tabular-nums transition-colors ${
                          activeDaysPerWeek === d
                            ? "border-[#0F766E] bg-[#0F766E] text-white"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {d} hr
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-slate-500 tabular-nums">
                    Panduan per sesi momentum: ≈ $
                    {(
                      liveResolvedTargets.weeklyUsd /
                      Math.max(1, activeDaysPerWeek)
                    ).toFixed(2)}
                    /sesi • Rata-rata kalender tetap ÷ 7 / ÷ 30
                  </p>
                </div>
              </div>
            </div>

            {/* Auto-Target 3-Period Box */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/75 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Target Profit
                </span>

                <div
                  role="tablist"
                  aria-label="Satuan target"
                  className="flex rounded-md border border-slate-200 bg-white p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={targetUnit === "usd"}
                    onClick={() => handleSwitchTargetUnit("usd")}
                    className={`cursor-pointer rounded-sm px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      targetUnit === "usd"
                        ? "bg-[#0F766E] text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Dolar ($ USDT)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={targetUnit === "pct"}
                    onClick={() => handleSwitchTargetUnit("pct")}
                    className={`cursor-pointer rounded-sm px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      targetUnit === "pct"
                        ? "bg-[#0F766E] text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Persen (%)
                  </button>
                </div>
              </div>

              {/* 3 Linked Inputs: Bulanan, Mingguan, Harian */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {/* Monthly */}
                <div
                  className={`rounded-md border p-2.5 transition-colors duration-150 motion-reduce:transition-none ${
                    activePeriodSource === "monthly"
                      ? "border-[#0F766E] bg-white"
                      : "border-slate-200 bg-white/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label
                      htmlFor="auto-target-monthly"
                      className="text-xs font-semibold text-slate-800"
                    >
                      Bulanan
                    </label>
                    <span
                      className={`rounded-sm px-1.5 py-0.5 text-[10px] font-medium ${
                        activePeriodSource === "monthly"
                          ? "bg-[#F0FDFA] text-[#0F766E]"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {activePeriodSource === "monthly" ? "Input" : "Auto"}
                    </span>
                  </div>
                  <div className="relative">
                    {targetUnit === "usd" ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                      >
                        $
                      </span>
                    ) : null}
                    <input
                      id="auto-target-monthly"
                      type="number"
                      step="any"
                      min="0"
                      value={monthlyTargetInput}
                      onChange={(e) =>
                        handleTargetInputChange("monthly", e.target.value)
                      }
                      placeholder={targetUnit === "usd" ? "300" : "45"}
                      className={`${INPUT_CLASS} font-semibold tabular-nums ${
                        targetUnit === "usd" ? "pl-6" : "pr-7"
                      }`}
                    />
                    {targetUnit === "pct" ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                      >
                        %
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[11px] tabular-nums text-slate-600">
                    {targetUnit === "usd"
                      ? `≈ ${liveResolvedTargets.monthlyPct.toFixed(1)}% dr modal`
                      : `≈ $${liveResolvedTargets.monthlyUsd.toFixed(2)}`}
                  </p>
                </div>

                {/* Weekly */}
                <div
                  className={`rounded-md border p-2.5 transition-colors duration-150 motion-reduce:transition-none ${
                    activePeriodSource === "weekly"
                      ? "border-[#0F766E] bg-white"
                      : "border-slate-200 bg-white/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label
                      htmlFor="auto-target-weekly"
                      className="text-xs font-semibold text-slate-800"
                    >
                      Mingguan
                    </label>
                    <span
                      className={`rounded-sm px-1.5 py-0.5 text-[10px] font-medium ${
                        activePeriodSource === "weekly"
                          ? "bg-[#F0FDFA] text-[#0F766E]"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {activePeriodSource === "weekly" ? "Input" : "Auto"}
                    </span>
                  </div>
                  <div className="relative">
                    {targetUnit === "usd" ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                      >
                        $
                      </span>
                    ) : null}
                    <input
                      id="auto-target-weekly"
                      type="number"
                      step="any"
                      min="0"
                      value={weeklyTargetInput}
                      onChange={(e) =>
                        handleTargetInputChange("weekly", e.target.value)
                      }
                      placeholder={targetUnit === "usd" ? "70" : "10.5"}
                      className={`${INPUT_CLASS} font-semibold tabular-nums ${
                        targetUnit === "usd" ? "pl-6" : "pr-7"
                      }`}
                    />
                    {targetUnit === "pct" ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                      >
                        %
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[11px] tabular-nums text-slate-600">
                    {targetUnit === "usd"
                      ? `≈ ${liveResolvedTargets.weeklyPct.toFixed(1)}% dr modal`
                      : `≈ $${liveResolvedTargets.weeklyUsd.toFixed(2)}`}
                  </p>
                </div>

                {/* Daily */}
                <div
                  className={`rounded-md border p-2.5 transition-colors duration-150 motion-reduce:transition-none ${
                    activePeriodSource === "daily"
                      ? "border-[#0F766E] bg-white"
                      : "border-slate-200 bg-white/80"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label
                      htmlFor="auto-target-daily"
                      className="text-xs font-semibold text-slate-800"
                    >
                      Harian
                    </label>
                    <span
                      className={`rounded-sm px-1.5 py-0.5 text-[10px] font-medium ${
                        activePeriodSource === "daily"
                          ? "bg-[#F0FDFA] text-[#0F766E]"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {activePeriodSource === "daily" ? "Input" : "Auto"}
                    </span>
                  </div>
                  <div className="relative">
                    {targetUnit === "usd" ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                      >
                        $
                      </span>
                    ) : null}
                    <input
                      id="auto-target-daily"
                      type="number"
                      step="any"
                      min="0"
                      value={dailyTargetInput}
                      onChange={(e) =>
                        handleTargetInputChange("daily", e.target.value)
                      }
                      placeholder={targetUnit === "usd" ? "10" : "1.5"}
                      className={`${INPUT_CLASS} font-semibold tabular-nums ${
                        targetUnit === "usd" ? "pl-6" : "pr-7"
                      }`}
                    />
                    {targetUnit === "pct" ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                      >
                        %
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-[11px] tabular-nums text-slate-600">
                    {targetUnit === "usd"
                      ? `≈ ${liveResolvedTargets.dailyPct.toFixed(2)}% dr modal`
                      : `≈ $${liveResolvedTargets.dailyUsd.toFixed(2)}`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-slate-500">
                  1 Minggu = 7 Hari • 1 Bulan = 30 Hari
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "$20/mgg", weeklyUsd: 20 },
                    { label: "$30/mgg", weeklyUsd: 30 },
                    { label: "$50/mgg", weeklyUsd: 50 },
                    { label: "$70/mgg", weeklyUsd: 70 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleApplyWeeklyPreset(preset.weeklyUsd)}
                      className="cursor-pointer rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Auto-Reminder Dollar Thresholds Summary */}
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2.5 text-[11px] space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <BellRing
                    aria-hidden="true"
                    className="h-3.5 w-3.5 text-[#0F766E]"
                  />
                  <span>Reminder Otomatis Jurnal (Anti-Overtrade)</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 tabular-nums text-slate-600">
                  <div className="flex items-center justify-between rounded-sm bg-emerald-50/70 px-2 py-1 text-emerald-800">
                    <span>Cukup Harian:</span>
                    <strong className="font-semibold">
                      +${liveResolvedTargets.dailyUsd.toFixed(2)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between rounded-sm bg-emerald-50/70 px-2 py-1 text-emerald-900">
                    <span>Cukup Mingguan:</span>
                    <strong className="font-semibold">
                      +${liveResolvedTargets.weeklyUsd.toFixed(2)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between rounded-sm bg-red-50/70 px-2 py-1 text-red-800">
                    <span>Stop Rugi Harian:</span>
                    <strong className="font-semibold">
                      -${liveMaxLossDailyUsd.toFixed(2)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between rounded-sm bg-red-50/70 px-2 py-1 text-red-900">
                    <span>Stop Rugi Mingguan:</span>
                    <strong className="font-semibold">
                      -${liveMaxLossWeeklyUsd.toFixed(2)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Dollar Loss Limits (Per-Trade, Per-Day, Per-Week) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="plan-max-loss-trade-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Maks Rugi / Trade ($)
                </label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                  >
                    $
                  </span>
                  <input
                    id="plan-max-loss-trade-usd"
                    type="number"
                    step="any"
                    min="0.1"
                    value={maxLossPerTradeUsdInput}
                    onChange={(e) => {
                      setMaxLossPerTradeUsdInput(e.target.value);
                      setCalcRiskUsd(e.target.value);
                    }}
                    placeholder="2.00"
                    className={`${INPUT_CLASS} pl-6 tabular-nums`}
                  />
                </div>
                <p className="mt-1 text-[11px] tabular-nums text-slate-500">
                  ≈{" "}
                  {liveCapital > 0
                    ? ((liveMaxLossPerTradeUsd / liveCapital) * 100).toFixed(1)
                    : "0"}
                  % dr modal
                </p>
              </div>

              <div>
                <label
                  htmlFor="plan-max-loss-daily-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Stop Rugi Harian ($)
                </label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                  >
                    $
                  </span>
                  <input
                    id="plan-max-loss-daily-usd"
                    type="number"
                    step="any"
                    min="0.1"
                    value={maxLossDailyUsdInput}
                    onChange={(e) => setMaxLossDailyUsdInput(e.target.value)}
                    placeholder="3.30"
                    className={`${INPUT_CLASS} pl-6 tabular-nums`}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Rem stop harian (~60% target hr)
                </p>
              </div>

              <div>
                <label
                  htmlFor="plan-max-loss-weekly-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Stop Rugi Mingguan ($)
                </label>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                  >
                    $
                  </span>
                  <input
                    id="plan-max-loss-weekly-usd"
                    type="number"
                    step="any"
                    min="0.1"
                    value={maxLossWeeklyUsdInput}
                    onChange={(e) => setMaxLossWeeklyUsdInput(e.target.value)}
                    placeholder="8.25"
                    className={`${INPUT_CLASS} pl-6 tabular-nums`}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Istirahat s/d Senin (~2.5× harian)
                </p>
              </div>
            </div>

            {/* Base Capital (Flat / Non-Compounding) */}
            <div>
              <label
                htmlFor="plan-base-cap"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Modal Kerja Tetap ($ USDT • Tanpa Compounding)
              </label>
              <input
                id="plan-base-cap"
                type="number"
                step="any"
                min="0"
                value={baseCapOverride}
                onChange={(e) => setBaseCapOverride(e.target.value)}
                placeholder={`Modal Dasar Tetap ($${counters.effectiveCapital.toFixed(2)})`}
                className={`${INPUT_CLASS} tabular-nums`}
              />
              <p className="mt-1 text-[11px] text-slate-600">
                Modal kerja <strong>tidak digulung (non-compounding)</strong> —
                profit otomatis masuk ke Kantong Target, sedangkan risiko per
                trade tetap stabil.
              </p>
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

            <div className="pt-1">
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
                    : "Simpan Target & Batas Rugi ($)"}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Right / Second: Interactive Dollar ($) Position Size & Anti-Fee Calculator */}
        <section
          aria-label="Kalkulator ukuran posisi futures dalam dolar"
          className="rounded-lg border border-slate-200 bg-white overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900">
                Kalkulator Ukuran Posisi &amp; Estimasi Fee ($)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Hitung berapa ukuran posisi &amp; margin agar rugi saat kena SL
                sesuai batas Dolar ($) kamu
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
            {/* Dollar Risk Budget + Order Execution */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="calc-risk-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Siap Rugi jika Kena SL ($ USDT)
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                    >
                      $
                    </span>
                    <input
                      id="calc-risk-usd"
                      type="number"
                      step="any"
                      min="0.1"
                      value={calcRiskUsd}
                      onChange={(e) => setCalcRiskUsd(e.target.value)}
                      className={`${INPUT_CLASS} pl-6 font-semibold tabular-nums`}
                    />
                  </div>
                  {["1", "2", "5", "10"].map((presetUsd) => (
                    <button
                      key={presetUsd}
                      type="button"
                      onClick={() => setCalcRiskUsd(presetUsd)}
                      className={`cursor-pointer rounded-md border px-2 py-2 text-xs font-medium tabular-nums transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                        calcRiskUsd === presetUsd
                          ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E] font-semibold"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      ${presetUsd}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Tipe Order (Dampak Fee)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    aria-pressed={orderExecution === "maker"}
                    onClick={() => setOrderExecution("maker")}
                    className={`cursor-pointer rounded-md border py-2 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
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
                    className={`cursor-pointer rounded-md border py-2 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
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
                    htmlFor="calc-tp-usd"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Target Untung TP ($)
                  </label>
                  <div className="relative">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400"
                    >
                      $
                    </span>
                    <input
                      id="calc-tp-usd"
                      type="number"
                      step="any"
                      min="0.1"
                      value={targetProfitUsd}
                      onChange={(e) => setTargetProfitUsd(e.target.value)}
                      className={`${INPUT_CLASS} pl-6 tabular-nums`}
                    />
                  </div>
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

            {/* Output Readout (100% Dollar) */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] p-3">
                  <p className="text-[11px] font-medium text-[#0F766E]">
                    Ukuran Posisi (Notional)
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
                      Jarak SL {sizingResult.slPct.toFixed(2)}%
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
                    Rugi Bersih jika SL
                  </p>
                  <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-red-700">
                    -${sizingResult.netLossAfterFeeUsd.toFixed(2)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-600">
                    Termasuk Fee ${sizingResult.roundTripFeeUsd.toFixed(2)}
                  </p>
                </div>

                <div className="rounded-md border border-slate-200 bg-white p-3">
                  <p className="text-[11px] font-medium text-slate-600">
                    Untung Bersih jika TP
                  </p>
                  <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-emerald-700">
                    +${Math.max(0, sizingResult.netWinAfterFeeUsd).toFixed(2)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-600">
                    Bersih dipotong Fee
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

            {/* Non-Compounding Harvest Projection Table */}
            <div className="pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
                Proyeksi Panen ke Kantong • Modal Tetap ${liveCapital.toFixed(0)} (+$
                {liveResolvedTargets.weeklyUsd.toFixed(2)}/Minggu, Tanpa Compounding)
              </h3>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th
                        scope="col"
                        className="px-3 py-2 text-left font-medium text-slate-600"
                      >
                        Minggu Ke-
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium text-slate-600"
                      >
                        Modal Kerja (Tetap)
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium text-slate-600"
                      >
                        Masuk Kantong Target
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium text-slate-600"
                      >
                        Risiko / Trade (Tetap)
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
                          -${row.tradeLossCap.toFixed(2)}/trade
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
