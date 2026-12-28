"use client";

import { useMemo, useState } from "react";
import { computeHabitStreak, makeVaultId, toLocalDateKey } from "@/lib/vault";
import type {
  CexAccount,
  HabitDefinition,
  HabitIconKey,
  PersonalVaultState,
  Trade,
} from "@/lib/types";
import { HabitIconBadge } from "./GoalPocketsWorkspace";
import { PnlCalendar } from "./PnlCalendar";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Flame,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";

export interface HabitTimerState {
  habitId: string;
  isRunning: boolean;
  startedAtMs: number | null;
  accumulatedSec: number;
  sessionStartedIso: string | null;
  targetChimeFired: boolean;
}

export function getLiveElapsedSeconds(
  timer: HabitTimerState,
  nowMs: number
): number {
  if (timer.isRunning && timer.startedAtMs !== null) {
    return (
      timer.accumulatedSec +
      Math.max(0, Math.floor((nowMs - timer.startedAtMs) / 1000))
    );
  }
  return timer.accumulatedSec;
}

export function formatClockMmSs(totalSeconds: number): string {
  const abs = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

const HABIT_ICON_OPTIONS: Array<{
  key: HabitIconKey;
  label: string;
  color: string;
}> = [
  { key: "guitar", label: "Gitar", color: "#0F766E" },
  { key: "drum", label: "Drum", color: "#D97706" },
  { key: "music", label: "Musik", color: "#0284C7" },
  { key: "dumbbell", label: "Olahraga", color: "#059669" },
  { key: "book", label: "Belajar", color: "#4F46E5" },
  { key: "sparkles", label: "Lainnya", color: "#E11D48" },
];

interface HabitRoutineWorkspaceProps {
  vault: PersonalVaultState;
  timerState: HabitTimerState;
  nowMs: number;
  onSelectTimerHabit: (habitId: string) => void;
  onTimerStart: (habitId: string) => void;
  onTimerPause: () => void;
  onTimerResume: () => void;
  onTimerReset: () => void;
  onTimerFinishAndSave: (note?: string) => Promise<void>;
  onLogManualSession: (
    habitId: string,
    dateKey: string,
    minutes: number,
    note?: string
  ) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onSaveHabitsConfig: (nextHabits: HabitDefinition[]) => Promise<void>;
  notifPermission: NotificationPermission | "unsupported";
  onRequestNotifPermission: () => void;
  // Calendar props
  trades: Trade[];
  accounts: CexAccount[];
  selectedAccountId: string;
  dailyTargetUsd: number;
  dailyMaxLossUsd: number;
  usdToIdr: number;
  onOpenTradeModal?: () => void;
}

export function HabitRoutineWorkspace({
  vault,
  timerState,
  nowMs,
  onSelectTimerHabit,
  onTimerStart,
  onTimerPause,
  onTimerResume,
  onTimerReset,
  onTimerFinishAndSave,
  onLogManualSession,
  onDeleteSession,
  onSaveHabitsConfig,
  notifPermission,
  onRequestNotifPermission,
  trades,
  accounts,
  selectedAccountId,
  dailyTargetUsd,
  dailyMaxLossUsd,
  usdToIdr,
  onOpenTradeModal,
}: HabitRoutineWorkspaceProps) {
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [sessionNote, setSessionNote] = useState("");
  const [savingSession, setSavingSession] = useState(false);

  // Add / Edit Habit Form State
  const [habitFormOpen, setHabitFormOpen] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [habitName, setHabitName] = useState("");
  const [habitIcon, setHabitIcon] = useState<HabitIconKey>("guitar");
  const [habitTargetMin, setHabitTargetMin] = useState("30");
  const [habitReminderEnabled, setHabitReminderEnabled] = useState(true);
  const [habitReminderTime, setHabitReminderTime] = useState("19:00");
  const [savingHabitCfg, setSavingHabitCfg] = useState(false);

  const selectedHabit = useMemo(() => {
    return (
      vault.habits.find((h) => h.id === timerState.habitId) ??
      vault.habits[0] ??
      null
    );
  }, [vault.habits, timerState.habitId]);

  const elapsedSec = getLiveElapsedSeconds(timerState, nowMs);
  const targetSec = (selectedHabit?.targetMinutes ?? 30) * 60;
  const remainingSec = targetSec - elapsedSec;
  const isOvertime = remainingSec < 0;
  const timerProgressPct = Math.min(
    100,
    Math.round((elapsedSec / Math.max(1, targetSec)) * 100)
  );
  const hasActiveSession = timerState.isRunning || elapsedSec > 0;

  // Today's sessions & per-habit breakdown
  const todaySessions = useMemo(() => {
    return vault.habitSessions
      .filter((s) => s.dateKey === todayKey)
      .sort(
        (a, b) =>
          new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime()
      );
  }, [vault.habitSessions, todayKey]);

  const habitCardsData = useMemo(() => {
    return vault.habits.map((h) => {
      const hTodaySessions = todaySessions.filter((s) => s.habitId === h.id);
      const completedSec = hTodaySessions.reduce(
        (sum, s) => sum + s.durationSeconds,
        0
      );
      const liveExtraSec =
        selectedHabit?.id === h.id ? elapsedSec : 0;
      const totalWithLiveSec = completedSec + liveExtraSec;
      const completedMin = Math.floor(completedSec / 60);
      const pct = Math.min(
        100,
        Math.round(
          (totalWithLiveSec / Math.max(60, h.targetMinutes * 60)) * 100
        )
      );
      const streak = computeHabitStreak(h, vault.habitSessions);
      const isDone = completedSec >= h.targetMinutes * 60;

      return {
        habit: h,
        sessionCountToday: hTodaySessions.length,
        completedSec,
        completedMin,
        pct,
        streak,
        isDone,
      };
    });
  }, [
    vault.habits,
    vault.habitSessions,
    todaySessions,
    selectedHabit?.id,
    elapsedSec,
  ]);

  const currentHabitSessionNumber = useMemo(() => {
    if (!selectedHabit) return 1;
    const count = todaySessions.filter(
      (s) => s.habitId === selectedHabit.id
    ).length;
    return count + 1;
  }, [selectedHabit, todaySessions]);

  function openNewHabitForm() {
    setEditingHabitId(null);
    setHabitName("");
    setHabitIcon("music");
    setHabitTargetMin("30");
    setHabitReminderEnabled(true);
    setHabitReminderTime("19:30");
    setHabitFormOpen(true);
  }

  function openEditHabitForm(h: HabitDefinition) {
    setEditingHabitId(h.id);
    setHabitName(h.name);
    setHabitIcon(h.icon);
    setHabitTargetMin(String(h.targetMinutes));
    setHabitReminderEnabled(h.reminderEnabled);
    setHabitReminderTime(h.reminderTime);
    setHabitFormOpen(true);
  }

  async function handleSaveHabitForm(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = habitName.trim();
    if (!cleanName) return;
    const mins = Math.max(1, Math.min(480, Math.round(Number(habitTargetMin) || 30)));
    const iconMeta =
      HABIT_ICON_OPTIONS.find((o) => o.key === habitIcon) ??
      HABIT_ICON_OPTIONS[0];
    const validTime = /^\d{2}:\d{2}$/.test(habitReminderTime)
      ? habitReminderTime
      : "19:00";

    setSavingHabitCfg(true);
    try {
      if (editingHabitId) {
        const next = vault.habits.map((h) =>
          h.id === editingHabitId
            ? {
                ...h,
                name: cleanName,
                icon: habitIcon,
                targetMinutes: mins,
                reminderEnabled: habitReminderEnabled,
                reminderTime: validTime,
                color: iconMeta.color,
              }
            : h
        );
        await onSaveHabitsConfig(next);
      } else {
        const created: HabitDefinition = {
          id: makeVaultId("habit"),
          name: cleanName,
          icon: habitIcon,
          targetMinutes: mins,
          reminderEnabled: habitReminderEnabled,
          reminderTime: validTime,
          color: iconMeta.color,
          createdAt: new Date().toISOString(),
        };
        await onSaveHabitsConfig([...vault.habits, created]);
        onSelectTimerHabit(created.id);
      }
      setHabitFormOpen(false);
      setEditingHabitId(null);
    } finally {
      setSavingHabitCfg(false);
    }
  }

  async function handleToggleHabitReminder(habit: HabitDefinition) {
    const next = vault.habits.map((h) =>
      h.id === habit.id ? { ...h, reminderEnabled: !h.reminderEnabled } : h
    );
    await onSaveHabitsConfig(next);
  }

  async function handleDeleteHabit(habit: HabitDefinition) {
    if (vault.habits.length <= 1) {
      window.alert("Minimal harus ada 1 rutinitas aktif.");
      return;
    }
    if (!window.confirm(`Hapus rutinitas "${habit.name}"?`)) return;
    const next = vault.habits.filter((h) => h.id !== habit.id);
    await onSaveHabitsConfig(next);
    if (selectedHabit?.id === habit.id && next[0]) {
      onSelectTimerHabit(next[0].id);
    }
  }

  async function handleFinishClick() {
    if (elapsedSec < 5) return;
    setSavingSession(true);
    try {
      await onTimerFinishAndSave(sessionNote.trim() || undefined);
      setSessionNote("");
    } finally {
      setSavingSession(false);
    }
  }

  async function handleQuickManualClick(habit: HabitDefinition) {
    setSavingSession(true);
    try {
      await onLogManualSession(
        habit.id,
        todayKey,
        habit.targetMinutes,
        sessionNote.trim() || `Sesi ${habit.targetMinutes} menit selesai`
      );
      setSessionNote("");
    } finally {
      setSavingSession(false);
    }
  }

  function handleSwitchHabitCard(habitId: string) {
    if (habitId === selectedHabit?.id) return;
    if (hasActiveSession) {
      const ok = window.confirm(
        "Timer sedang berjalan/di-pause. Ganti rutinitas akan mereset counter yang belum disimpan. Lanjutkan?"
      );
      if (!ok) return;
    }
    onSelectTimerHabit(habitId);
  }

  // SVG Ring for Studio Timer
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const dashOffset =
    circumference - (timerProgressPct / 100) * circumference;

  return (
    <div className="space-y-6">
      {/* TOP STUDIO SECTION: TIMER + HABIT CARDS & REMINDERS */}
      <section
        aria-label="Studio latihan dan timer rutinitas harian"
        className="grid grid-cols-1 gap-4 lg:grid-cols-12"
      >
        {/* LEFT 6 COLS: INTERACTIVE COUNTER, PAUSE & SESSION STUDIO */}
        <div className="wallet-hero-surface rounded-2xl p-5 sm:p-6 text-white lg:col-span-6 flex flex-col justify-between">
          <div>
            {/* Top Status & Session Counter */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#CCFBF1]">
                <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                <span>
                  {selectedHabit?.name ?? "Rutinitas"} • Sesi #
                  {currentHabitSessionNumber} Hari Ini
                </span>
              </span>

              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ${
                  timerState.isRunning
                    ? "bg-emerald-400/25 text-emerald-100 ring-1 ring-emerald-300/40"
                    : elapsedSec > 0
                      ? "bg-amber-400/25 text-amber-100 ring-1 ring-amber-300/40"
                      : "bg-white/10 text-teal-100"
                }`}
              >
                {timerState.isRunning
                  ? "● Sedang Latihan"
                  : elapsedSec > 0
                    ? "⏸ Di-Pause"
                    : "Siap Mulai"}
              </span>
            </div>

            {/* Quick Habit Selector Pills */}
            <div className="mt-3.5 flex flex-wrap gap-1.5">
              {vault.habits.map((h) => {
                const isSelected = h.id === selectedHabit?.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleSwitchHabitCard(h.id)}
                    className={`cursor-pointer inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                      isSelected
                        ? "bg-white text-[#08332E] shadow-xs"
                        : "bg-white/10 text-teal-100 hover:bg-white/20"
                    }`}
                  >
                    <HabitIconBadge icon={h.icon} className="h-3.5 w-3.5" />
                    <span>{h.name}</span>
                    <span className="opacity-75">({h.targetMinutes}m)</span>
                  </button>
                );
              })}
            </div>

            {/* Circular Timer Ring & Dual Counter (Countdown + Elapsed) */}
            <div className="my-6 flex flex-col items-center justify-center">
              <div className="relative flex h-52 w-52 items-center justify-center">
                <svg
                  className="h-full w-full -rotate-90"
                  viewBox="0 0 200 200"
                  aria-hidden="true"
                >
                  <circle
                    cx="100"
                    cy="100"
                    r={radius}
                    fill="none"
                    stroke="rgba(255,255,255,0.14)"
                    strokeWidth="12"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r={radius}
                    fill="none"
                    stroke={isOvertime ? "#34D399" : "#5EEAD4"}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={dashOffset}
                    className="transition-all duration-300"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-200/90">
                    {isOvertime ? "Target Tuntas • Bonus" : "Sisa Waktu"}
                  </span>
                  <span className="mt-0.5 font-mono text-4xl sm:text-5xl font-extrabold tracking-tight tabular-nums text-white">
                    {isOvertime
                      ? `+${formatClockMmSs(Math.abs(remainingSec))}`
                      : formatClockMmSs(remainingSec)}
                  </span>
                  <span className="mt-1.5 rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-teal-100">
                    Counter: {formatClockMmSs(elapsedSec)} /{" "}
                    {selectedHabit?.targetMinutes ?? 30}:00
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Primary Controls: Start, Pause/Resume, Save Session, Reset */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {!timerState.isRunning && elapsedSec === 0 ? (
                <button
                  type="button"
                  disabled={!selectedHabit}
                  onClick={() =>
                    selectedHabit && onTimerStart(selectedHabit.id)
                  }
                  className="cursor-pointer inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-extrabold text-[#08332E] shadow-sm hover:bg-teal-50 disabled:opacity-50"
                >
                  <Play aria-hidden="true" className="h-4 w-4 fill-current" />
                  <span>
                    Mulai Latihan ({selectedHabit?.targetMinutes ?? 30} Menit)
                  </span>
                </button>
              ) : (
                <>
                  {timerState.isRunning ? (
                    <button
                      type="button"
                      onClick={onTimerPause}
                      className="cursor-pointer inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-sm hover:bg-amber-300"
                    >
                      <Pause
                        aria-hidden="true"
                        className="h-4 w-4 fill-current"
                      />
                      <span>Pause</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onTimerResume}
                      className="cursor-pointer inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-extrabold text-[#08332E] shadow-sm hover:bg-teal-50"
                    >
                      <Play
                        aria-hidden="true"
                        className="h-4 w-4 fill-current"
                      />
                      <span>Lanjut</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={savingSession || elapsedSec < 5}
                    onClick={() => void handleFinishClick()}
                    className="cursor-pointer inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-3 text-sm font-extrabold text-slate-950 shadow-sm hover:bg-emerald-300 disabled:opacity-40"
                  >
                    <Check aria-hidden="true" className="h-4 w-4 stroke-[2.5]" />
                    <span>Simpan Sesi</span>
                  </button>

                  <button
                    type="button"
                    onClick={onTimerReset}
                    aria-label="Reset timer ke 00:00"
                    title="Reset timer"
                    className="cursor-pointer inline-flex items-center justify-center rounded-xl bg-white/12 p-3 text-teal-100 hover:bg-white/20 hover:text-white"
                  >
                    <RotateCcw aria-hidden="true" className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>

            {/* Session Note + Quick Manual Log */}
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="text"
                value={sessionNote}
                onChange={(e) => setSessionNote(e.target.value)}
                placeholder={`Catatan sesi (mis: Latihan chord / tempo ${selectedHabit?.name ?? ""})`}
                className="w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-xs text-white placeholder:text-teal-100/60 focus:border-white/40 focus:outline-none"
              />
              {selectedHabit && !hasActiveSession ? (
                <button
                  type="button"
                  disabled={savingSession}
                  onClick={() => void handleQuickManualClick(selectedHabit)}
                  className="cursor-pointer shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-teal-50 hover:bg-white/20"
                >
                  <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Catat Selesai {selectedHabit.targetMinutes}m</span>
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* RIGHT 6 COLS: HABIT LIST, DAILY PROGRESS, REMINDERS & TODAY'S SESSIONS */}
        <div className="flex flex-col gap-4 lg:col-span-6">
          {/* Habit Cards + Reminder Config */}
          <div className="wallet-card rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Target &amp; Pengingat Rutinitas
                </h2>
                <p className="text-xs text-slate-500">
                  Otomatis mengingatkan tiap hari jika target sesi belum tuntas
                </p>
              </div>

              <div className="flex items-center gap-2">
                {notifPermission === "default" ? (
                  <button
                    type="button"
                    onClick={onRequestNotifPermission}
                    className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                  >
                    <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Aktifkan Notif</span>
                  </button>
                ) : notifPermission === "granted" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                    <Bell aria-hidden="true" className="h-3 w-3" />
                    <span>Notif Aktif</span>
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={openNewHabitForm}
                  className="cursor-pointer inline-flex items-center gap-1 rounded-xl bg-[#0F766E] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#115E59]"
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Tambah</span>
                </button>
              </div>
            </div>

            {/* Inline Create / Edit Habit Form */}
            {habitFormOpen ? (
              <form
                onSubmit={handleSaveHabitForm}
                className="mt-4 rounded-xl border border-[#0F766E]/30 bg-[#F0FDFA]/50 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900">
                    {editingHabitId
                      ? "Edit Rutinitas & Jam Pengingat"
                      : "Tambah Rutinitas Harian Baru"}
                  </p>
                  <button
                    type="button"
                    onClick={() => setHabitFormOpen(false)}
                    className="cursor-pointer text-slate-400 hover:text-slate-600"
                  >
                    <X aria-hidden="true" className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Nama Rutinitas
                    </label>
                    <input
                      type="text"
                      required
                      value={habitName}
                      onChange={(e) => setHabitName(e.target.value)}
                      placeholder="Misal: Main Gitar / Main Drum"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Target (Menit/Hari)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="480"
                      required
                      value={habitTargetMin}
                      onChange={(e) => setHabitTargetMin(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold tabular-nums text-slate-900 focus:border-[#0F766E] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {HABIT_ICON_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setHabitIcon(opt.key)}
                        className={`cursor-pointer inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                          habitIcon === opt.key
                            ? "border-[#0F766E] bg-white text-[#0F766E]"
                            : "border-slate-200 bg-white/70 text-slate-600"
                        }`}
                      >
                        <HabitIconBadge icon={opt.key} className="h-3 w-3" />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={habitReminderEnabled}
                        onChange={(e) =>
                          setHabitReminderEnabled(e.target.checked)
                        }
                        className="rounded border-slate-300 text-[#0F766E]"
                      />
                      <span>Pengingat</span>
                    </label>
                    <input
                      type="time"
                      value={habitReminderTime}
                      onChange={(e) => setHabitReminderTime(e.target.value)}
                      disabled={!habitReminderEnabled}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold tabular-nums text-slate-900 disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setHabitFormOpen(false)}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingHabitCfg}
                    className="cursor-pointer rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#115E59]"
                  >
                    Simpan Rutinitas
                  </button>
                </div>
              </form>
            ) : null}

            {/* Habit Cards List */}
            <div className="mt-4 space-y-3">
              {habitCardsData.map(
                ({
                  habit,
                  sessionCountToday,
                  completedMin,
                  pct,
                  streak,
                  isDone,
                }) => {
                  const isCurrentTimer = selectedHabit?.id === habit.id;
                  return (
                    <div
                      key={habit.id}
                      className={`rounded-xl border p-3.5 transition-all ${
                        isCurrentTimer
                          ? "border-[#0F766E] bg-[#F0FDFA]/60 ring-1 ring-[#0F766E]/20"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                            style={{
                              backgroundColor: habit.color || "#0F766E",
                            }}
                          >
                            <HabitIconBadge icon={habit.icon} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="truncate font-display text-sm font-bold text-slate-900">
                                {habit.name}
                              </p>
                              {isDone ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  <CheckCircle2
                                    aria-hidden="true"
                                    className="h-3 w-3"
                                  />
                                  Selesai
                                </span>
                              ) : null}
                              {streak > 0 ? (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold tabular-nums text-amber-800">
                                  <Flame
                                    aria-hidden="true"
                                    className="h-3 w-3"
                                  />
                                  {streak} hari
                                </span>
                              ) : null}
                            </div>
                            <p className="text-xs tabular-nums text-slate-500">
                              <strong className="text-slate-700">
                                {completedMin} / {habit.targetMinutes} menit
                              </strong>{" "}
                              • {sessionCountToday} sesi hari ini
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleToggleHabitReminder(habit)}
                            title={
                              habit.reminderEnabled
                                ? `Pengingat aktif jam ${habit.reminderTime} (klik untuk matikan)`
                                : "Pengingat nonaktif (klik untuk aktifkan)"
                            }
                            className={`cursor-pointer inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums ${
                              habit.reminderEnabled
                                ? "border-teal-200 bg-teal-50 text-[#0F766E]"
                                : "border-slate-200 bg-slate-50 text-slate-400"
                            }`}
                          >
                            {habit.reminderEnabled ? (
                              <Bell aria-hidden="true" className="h-3 w-3" />
                            ) : (
                              <BellOff aria-hidden="true" className="h-3 w-3" />
                            )}
                            <span>{habit.reminderTime}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditHabitForm(habit)}
                            aria-label={`Edit ${habit.name}`}
                            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>

                          {vault.habits.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteHabit(habit)}
                              aria-label={`Hapus ${habit.name}`}
                              className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              />
                            </button>
                          ) : null}

                          {!isCurrentTimer ? (
                            <button
                              type="button"
                              onClick={() => handleSwitchHabitCard(habit.id)}
                              className="cursor-pointer rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0F766E]"
                            >
                              Pilih Timer
                            </button>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isDone
                              ? "#059669"
                              : habit.color || "#0F766E",
                          }}
                        />
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          </div>

          {/* Today's Completed Sessions Log */}
          <div className="wallet-card rounded-2xl border border-slate-200 bg-white p-5 flex-1">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Log Sesi Hari Ini ({todaySessions.length} Sesi)
              </h3>
              <span className="text-xs font-semibold tabular-nums text-[#0F766E]">
                Total{" "}
                {Math.floor(
                  todaySessions.reduce((acc, s) => acc + s.durationSeconds, 0) /
                    60
                )}{" "}
                menit
              </span>
            </div>

            {todaySessions.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                Belum ada sesi latihan tersimpan hari ini. Tekan{" "}
                <strong>Mulai Latihan</strong> di panel timer untuk merekam Sesi
                #1!
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {todaySessions.map((s, index) => {
                  const h = vault.habits.find((item) => item.id === s.habitId);
                  const startStr = new Date(s.startedAt).toLocaleTimeString(
                    "id-ID",
                    {
                      hour: "2-digit",
                      minute: "2-digit",
                    }
                  );
                  const mins = Math.floor(s.durationSeconds / 60);
                  const secs = s.durationSeconds % 60;

                  return (
                    <li
                      key={s.id}
                      className="flex items-center justify-between gap-2 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-slate-700">
                          Sesi #{index + 1}
                        </span>
                        <span className="font-semibold text-slate-900 truncate">
                          {h?.name ?? "Rutinitas"}
                        </span>
                        <span className="font-bold tabular-nums text-[#0F766E]">
                          {mins}m {secs > 0 ? `${secs}d` : ""}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          • {startStr}
                        </span>
                        {s.note ? (
                          <span className="truncate text-slate-500">
                            ({s.note})
                          </span>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        onClick={() => void onDeleteSession(s.id)}
                        aria-label="Hapus sesi ini"
                        className="cursor-pointer rounded-md p-1 text-slate-300 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* EMBEDDED UNIFIED CALENDAR (HABIT + OPTIONAL PNL) */}
      <PnlCalendar
        trades={trades}
        accounts={accounts}
        selectedAccountId={selectedAccountId}
        dailyTargetUsd={dailyTargetUsd}
        dailyMaxLossUsd={dailyMaxLossUsd}
        usdToIdr={usdToIdr}
        onOpenTradeModal={onOpenTradeModal}
        habits={vault.habits}
        habitSessions={vault.habitSessions}
        defaultCalendarFocus={trades.length === 0 ? "habits" : "all"}
        onQuickLogHabitDate={(habitId, dateKey, minutes) => {
          void onLogManualSession(
            habitId,
            dateKey,
            minutes,
            `Dicatat dari kalender (${minutes}m)`
          );
        }}
        onDeleteHabitSession={(sessionId) => {
          void onDeleteSession(sessionId);
        }}
      />
    </div>
  );
}
