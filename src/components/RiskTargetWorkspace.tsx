"use client";

import { useMemo, useState } from "react";
import { DEFAULT_TRADING_PLAN, deriveAutoTargets } from "@/lib/pnl";
import type {
  DisciplineCounters,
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
  const isDanger = reminder.kind === "max_loss_rr_exceeded";
  const isPositive = reminder.kind === "target_rr_exceeded";

  const modalTitle = isDanger
    ? `Batas Rugi Harian (-$${counters.dailyMaxLossUsd.toFixed(2)}) Terlewati`
    : isPositive
      ? `Target Profit Harian (+$${counters.dailyTargetUsd.toFixed(2)}) Terlampaui!`
      : "Reminder Otomatis Target & Batas Rugi Harian";

  const modalSubtitle = isDanger
    ? "Pengingat otomatis jurnal untuk melindungi sisa modal uang asli hari ini."
    : "Pengingat otomatis jurnal agar profit harian tidak habis kembali karena overtrading.";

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
            <p className="text-[11px] text-slate-600">Hasil Hari Ini</p>
            <p
              className={`mt-0.5 font-display text-base font-semibold tabular-nums ${
                counters.todayRealPnl > 0
                  ? "text-emerald-700"
                  : counters.todayRealPnl < 0
                    ? "text-red-700"
                    : "text-slate-900"
              }`}
            >
              {fmtUsd(counters.todayRealPnl)}
            </p>
            <p className="text-[11px] tabular-nums text-slate-600">
              {counters.todayTradeCount} trade hari ini
            </p>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-600">
              {isDanger ? "Batas Rugi Harian" : "Target Harian"}
            </p>
            <p className="mt-0.5 font-display text-base font-semibold tabular-nums text-slate-900">
              {isDanger
                ? `-$${counters.dailyMaxLossUsd.toFixed(2)}`
                : `+$${counters.dailyTargetUsd.toFixed(2)}`}
            </p>
            <p className="text-[11px] tabular-nums text-slate-600">
              {isDanger
                ? "Sisa aman $0.00"
                : `${counters.dailyProgressPct}% tercapai`}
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

interface TargetGuardrailStripProps {
  counters: DisciplineCounters;
  onOpenRiskTab?: () => void;
}

export function TargetGuardrailStrip({
  counters,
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

  return (
    <section
      aria-label="Progress dan status target harian, mingguan, dan bulanan"
      className="space-y-3"
    >
      {/* Unified 3-Period Target Progress & Status Card (100% Dollar-based) */}
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-display font-semibold text-slate-900">
              <Target aria-hidden="true" className="h-3.5 w-3.5 text-[#0F766E]" />
              <span>Progress &amp; Status Target ($)</span>
            </span>

            <span className="rounded-sm bg-[#F0FDFA] px-2 py-0.5 font-medium tabular-nums text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/20">
              Maks Rugi/Trade: -${counters.oneRUsd.toFixed(2)}
            </span>

            <span
              className={`rounded-sm px-2 py-0.5 font-medium tabular-nums ring-1 ring-inset ${
                counters.isDailyLockedOut
                  ? "bg-red-50 text-red-700 ring-red-600/20"
                  : counters.dailyLossUsedPct >= 50
                    ? "bg-amber-50 text-[#B45309] ring-amber-600/20"
                    : "bg-slate-100 text-slate-700 ring-slate-500/20"
              }`}
            >
              Batas Rugi Harian -${counters.dailyMaxLossUsd.toFixed(2)} (Sisa
              Aman ${counters.dailyBufferRemainingUsd.toFixed(2)})
            </span>

            {achievedCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-sm bg-emerald-50 px-2 py-0.5 font-medium tabular-nums text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                <CheckCircle2 aria-hidden="true" className="h-3 w-3" />
                <span>{achievedCount}/3 Target Tercapai</span>
              </span>
            ) : null}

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
                Fee: ${counters.totalFeesPaid.toFixed(2)} ({counters.feeDragPct}%)
              </span>
            ) : null}
          </div>

          {onOpenRiskTab ? (
            <button
              type="button"
              onClick={onOpenRiskTab}
              className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-medium text-[#0F766E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
            >
              <Calculator aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Atur Target &amp; Batas Rugi ($) →</span>
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* Track 1: Daily Target & Status */}
          <div className="px-5 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700">
                Harian{" "}
                <span className="font-normal text-slate-500 tabular-nums">
                  ({counters.todayTradeCount} trade)
                </span>
              </span>
              <span
                className={`inline-flex items-center rounded-sm px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${dailyMeta.badgeClass}`}
              >
                {dailyMeta.label}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <div className="text-sm font-semibold">
                <span
                  className={
                    counters.todayRealPnl > 0
                      ? "text-emerald-700"
                      : counters.todayRealPnl < 0
                        ? "text-red-700"
                        : "text-slate-900"
                  }
                >
                  {fmtUsd(counters.todayRealPnl)}
                </span>{" "}
                <span className="text-xs font-normal text-slate-500">
                  / ${counters.dailyTargetUsd.toFixed(2)}
                </span>
              </div>
              <span className="text-xs font-semibold text-slate-700">
                {counters.dailyProgressPct}%
              </span>
            </div>

            <div
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={Math.max(
                0,
                Math.min(100, Math.round(counters.dailyProgressPct))
              )}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progres target harian ${counters.dailyProgressPct}%`}
            >
              <div
                className={`h-full rounded-full transition-all duration-200 motion-reduce:transition-none ${dailyMeta.barClass}`}
                style={{ width: `${dailyBarPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-slate-600">
              {counters.dailyStatus === "achieved" ? (
                <span className="font-medium text-emerald-700">
                  Surplus +{fmtUsd(counters.dailySurplusUsd, false)}
                </span>
              ) : (
                <span>
                  Kurang {fmtUsd(counters.dailyRemainingUsd, false)} ke target
                </span>
              )}
              <span>
                Sisa aman rugi: ${counters.dailyBufferRemainingUsd.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Track 2: Weekly Target & Status */}
          <div className="px-5 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700">
                Mingguan{" "}
                <span className="font-normal text-slate-500 tabular-nums">
                  ({counters.weekTradeCount} trade)
                </span>
              </span>
              <span
                className={`inline-flex items-center rounded-sm px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${weeklyMeta.badgeClass}`}
              >
                {weeklyMeta.label}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <div className="text-sm font-semibold">
                <span
                  className={
                    counters.weekRealPnl > 0
                      ? "text-emerald-700"
                      : counters.weekRealPnl < 0
                        ? "text-red-700"
                        : "text-slate-900"
                  }
                >
                  {fmtUsd(counters.weekRealPnl)}
                </span>{" "}
                <span className="text-xs font-normal text-slate-500">
                  / ${counters.weeklyTargetUsd.toFixed(2)}
                </span>
              </div>
              <span className="text-xs font-semibold text-slate-700">
                {counters.weeklyProgressPct}%
              </span>
            </div>

            <div
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={Math.max(
                0,
                Math.min(100, Math.round(counters.weeklyProgressPct))
              )}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progres target mingguan ${counters.weeklyProgressPct}%`}
            >
              <div
                className={`h-full rounded-full transition-all duration-200 motion-reduce:transition-none ${weeklyMeta.barClass}`}
                style={{ width: `${weekBarPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-slate-600">
              {counters.weeklyStatus === "achieved" ? (
                <span className="font-medium text-emerald-700">
                  Surplus +{fmtUsd(counters.weeklySurplusUsd, false)}
                </span>
              ) : (
                <span>
                  Kurang {fmtUsd(counters.weeklyRemainingUsd, false)}
                </span>
              )}
              {counters.weeklyRemainingUsd > 0 ? (
                <span>
                  Pace ~${counters.weeklyPacePerDayUsd.toFixed(2)}/hr (
                  {counters.weekDaysLeft} hr sisa)
                </span>
              ) : (
                <span>Target ${counters.weeklyTargetUsd.toFixed(2)} lulus</span>
              )}
            </div>
          </div>

          {/* Track 3: Monthly Target & Status */}
          <div className="px-5 py-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700">
                Bulanan{" "}
                <span className="font-normal text-slate-500 tabular-nums">
                  ({counters.monthTradeCount} trade)
                </span>
              </span>
              <span
                className={`inline-flex items-center rounded-sm px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${monthlyMeta.badgeClass}`}
              >
                {monthlyMeta.label}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 tabular-nums">
              <div className="text-sm font-semibold">
                <span
                  className={
                    counters.monthRealPnl > 0
                      ? "text-emerald-700"
                      : counters.monthRealPnl < 0
                        ? "text-red-700"
                        : "text-slate-900"
                  }
                >
                  {fmtUsd(counters.monthRealPnl)}
                </span>{" "}
                <span className="text-xs font-normal text-slate-500">
                  / ${counters.monthlyTargetUsd.toFixed(2)}
                </span>
              </div>
              <span className="text-xs font-semibold text-slate-700">
                {counters.monthlyProgressPct}%
              </span>
            </div>

            <div
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={Math.max(
                0,
                Math.min(100, Math.round(counters.monthlyProgressPct))
              )}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Progres target bulanan ${counters.monthlyProgressPct}%`}
            >
              <div
                className={`h-full rounded-full transition-all duration-200 motion-reduce:transition-none ${monthlyMeta.barClass}`}
                style={{ width: `${monthBarPct}%` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums text-slate-600">
              {counters.monthlyStatus === "achieved" ? (
                <span className="font-medium text-emerald-700">
                  Surplus +{fmtUsd(counters.monthlySurplusUsd, false)}
                </span>
              ) : (
                <span>
                  Kurang {fmtUsd(counters.monthlyRemainingUsd, false)}
                </span>
              )}
              {counters.monthlyRemainingUsd > 0 ? (
                <span>
                  Pace ~${counters.monthlyPacePerDayUsd.toFixed(2)}/hr (
                  {counters.monthDaysLeft} hr sisa)
                </span>
              ) : (
                <span>Target ${counters.monthlyTargetUsd.toFixed(2)} lulus</span>
              )}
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

  // Always default to Dollar ($ USDT) view first as preferred by user
  const initialDailyUsd = counters.dailyTargetUsd > 0 ? counters.dailyTargetUsd : 5;
  const initialWeeklyUsd =
    counters.weeklyTargetUsd > 0 ? counters.weeklyTargetUsd : 35;
  const initialMonthlyUsd =
    counters.monthlyTargetUsd > 0 ? counters.monthlyTargetUsd : 150;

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

  // Auto-synced Target Unit ($ USDT default, optional % Modal) & 3 linked inputs
  const [targetUnit, setTargetUnit] = useState<"usd" | "pct">("usd");
  const [activePeriodSource, setActivePeriodSource] =
    useState<TargetPeriodKey>("monthly");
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

  // Handle typing into ANY ONE of Harian / Mingguan / Bulanan -> auto-calculate the other two
  function handleTargetInputChange(source: TargetPeriodKey, rawText: string) {
    setActivePeriodSource(source);
    const parsed = Number(rawText);
    const validNum =
      rawText.trim() !== "" && Number.isFinite(parsed) && parsed > 0
        ? parsed
        : 0;
    const derived = deriveAutoTargets(source, validNum);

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

    const derived = deriveAutoTargets(activePeriodSource, converted);
    setTargetUnit(nextUnit);
    setDailyTargetInput(converted > 0 ? fmtInputNumber(derived.daily) : "");
    setWeeklyTargetInput(converted > 0 ? fmtInputNumber(derived.weekly) : "");
    setMonthlyTargetInput(converted > 0 ? fmtInputNumber(derived.monthly) : "");
  }

  function handleApplyDollarPreset(dailyUsdVal: number) {
    setTargetUnit("usd");
    setActivePeriodSource("daily");
    const derived = deriveAutoTargets("daily", dailyUsdVal);
    setDailyTargetInput(fmtInputNumber(derived.daily));
    setWeeklyTargetInput(fmtInputNumber(derived.weekly));
    setMonthlyTargetInput(fmtInputNumber(derived.monthly));
  }

  // Live full-precision targets from activePeriodSource
  const liveResolvedTargets = useMemo(() => {
    const activeVal =
      activePeriodSource === "daily"
        ? Number(dailyTargetInput) || 0
        : activePeriodSource === "weekly"
          ? Number(weeklyTargetInput) || 0
          : Number(monthlyTargetInput) || 0;

    const derived = deriveAutoTargets(activePeriodSource, activeVal);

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
  }, [
    activePeriodSource,
    dailyTargetInput,
    weeklyTargetInput,
    monthlyTargetInput,
    targetUnit,
    liveCapital,
  ]);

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

  // 4-Week & 12-Week Compounding Projection Table (in Dollars)
  const compoundingRows = useMemo(() => {
    const wPct = Math.max(0, liveResolvedTargets.weeklyPct || 10.5) / 100;
    const tradeRiskRatio =
      liveCapital > 0 ? liveMaxLossPerTradeUsd / liveCapital : 0.035;
    const checkpoints = [1, 2, 4, 8, 12];
    return checkpoints.map((wk) => {
      const projected = liveCapital * Math.pow(1 + wPct, wk);
      const nextTradeLossCap = projected * tradeRiskRatio;
      return {
        week: wk,
        capital: projected,
        gain: projected - liveCapital,
        tradeLossCap: nextTradeLossCap,
      };
    });
  }, [liveCapital, liveResolvedTargets.weeklyPct, liveMaxLossPerTradeUsd]);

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
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
      onPlanSaved(
        `Target & Batas Rugi ($) tersimpan: Harian +$${liveResolvedTargets.dailyUsd.toFixed(2)} • Mingguan +$${liveResolvedTargets.weeklyUsd.toFixed(2)} • Bulanan +$${liveResolvedTargets.monthlyUsd.toFixed(2)} • Stop Rugi Harian -$${liveMaxLossDailyUsd.toFixed(2)}.`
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
      <TargetGuardrailStrip counters={counters} />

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
                    { label: "$3/hr ($90/bln)", dailyUsd: 3 },
                    { label: "$5/hr ($150/bln)", dailyUsd: 5 },
                    { label: "$10/hr ($300/bln)", dailyUsd: 10 },
                    { label: "$25/hr ($750/bln)", dailyUsd: 25 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => handleApplyDollarPreset(preset.dailyUsd)}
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
                  <span>Reminder Otomatis Jurnal (Dalam Dolar $)</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 tabular-nums text-slate-600">
                  <div className="flex items-center justify-between rounded-sm bg-emerald-50/70 px-2 py-1 text-emerald-800">
                    <span>Ingatkan Kunci Profit:</span>
                    <strong className="font-semibold">
                      +${liveResolvedTargets.dailyUsd.toFixed(2)} / hari
                    </strong>
                  </div>
                  <div className="flex items-center justify-between rounded-sm bg-red-50/70 px-2 py-1 text-red-800">
                    <span>Ingatkan Stop Rugi:</span>
                    <strong className="font-semibold">
                      -${liveMaxLossDailyUsd.toFixed(2)} / hari
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Dollar Loss Limits (Per-Trade & Per-Day) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="plan-max-loss-trade-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Maksimal Rugi per 1x Trade ($ USDT)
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
                  % dari modal
                </p>
              </div>

              <div>
                <label
                  htmlFor="plan-max-loss-daily-usd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Batas Stop Rugi Sehari ($ USDT)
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
                    placeholder="5.00"
                    className={`${INPUT_CLASS} pl-6 tabular-nums`}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Otomatis muncul reminder stop jika rugi harian melewati angka
                  ini
                </p>
              </div>
            </div>

            {/* Base Capital */}
            <div>
              <label
                htmlFor="plan-base-cap"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Patokan Modal Uang Asli ($ USDT)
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
                Kosongkan agar mengikuti ekuitas live, atau isi misal{" "}
                <code>50</code> / <code>100</code> untuk mengunci patokan modal.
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

            {/* Compounding Projection Table */}
            <div className="pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">
                Proyeksi Pertumbuhan Modal ${liveCapital.toFixed(0)} (+$
                {liveResolvedTargets.weeklyUsd.toFixed(2)}/Minggu)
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
                        Estimasi Modal
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium text-slate-600"
                      >
                        Profit Terkumpul
                      </th>
                      <th
                        scope="col"
                        className="px-3 py-2 text-right font-medium text-slate-600"
                      >
                        Maks Rugi/Trade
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
