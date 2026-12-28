"use client";

import { useMemo, useState } from "react";
import { formatIdr } from "@/lib/coingecko";
import { computeHabitStreak, makeVaultId, toLocalDateKey } from "@/lib/vault";
import type {
  GoalPocket,
  GoalPocketEntry,
  HabitIconKey,
  PersonalVaultState,
  PocketIconKey,
} from "@/lib/types";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Drum,
  Dumbbell,
  Flame,
  Guitar,
  Laptop,
  Music,
  Pencil,
  Play,
  Plus,
  Shield,
  Sparkles,
  Target,
  Trash2,
  Wallet,
  BookOpen,
  Clock,
  X,
} from "lucide-react";

interface ActiveTimerSummary {
  habitId: string;
  habitName: string;
  formattedClock: string;
  isRunning: boolean;
}

interface GoalPocketsWorkspaceProps {
  vault: PersonalVaultState;
  usdToIdr: number;
  totalAssetsUsd: number;
  activeTimerSummary?: ActiveTimerSummary | null;
  onSaveVault: (next: PersonalVaultState) => Promise<void>;
  onStartHabitQuick: (habitId: string) => void;
  onOpenTab: (tab: "habits" | "wallet" | "trading") => void;
  onBannerMsg: (type: "ok" | "err", text: string) => void;
}

const POCKET_ICON_OPTIONS: Array<{
  key: PocketIconKey;
  label: string;
  color: string;
}> = [
  { key: "cpu", label: "PC / RAM", color: "#0F766E" },
  { key: "music", label: "Musik", color: "#D97706" },
  { key: "laptop", label: "Gadget", color: "#0284C7" },
  { key: "wallet", label: "Tabungan", color: "#059669" },
  { key: "shield", label: "Darurat", color: "#4F46E5" },
  { key: "sparkles", label: "Wishlist", color: "#E11D48" },
];

const STARTER_TEMPLATES: Array<{
  name: string;
  targetUsd: number;
  targetDays: number;
  icon: PocketIconKey;
  color: string;
  notes: string;
}> = [
  {
    name: "Beli RAM",
    targetUsd: 100,
    targetDays: 30,
    icon: "cpu",
    color: "#0F766E",
    notes: "Upgrade RAM PC / Laptop",
  },
  {
    name: "Gear Gitar & Drum",
    targetUsd: 150,
    targetDays: 45,
    icon: "music",
    color: "#D97706",
    notes: "Senar, stik drum & aksesoris latihan",
  },
  {
    name: "Dana Cadangan",
    targetUsd: 300,
    targetDays: 60,
    icon: "shield",
    color: "#0284C7",
    notes: "Simpanan aman sebelum mulai trading",
  },
];

function fmtUsd(val: number, withPlus = false): string {
  const sign = val > 0 ? (withPlus ? "+" : "") : val < 0 ? "-" : "";
  return `${sign}$${Math.abs(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function PocketIconBadge({
  icon,
  className = "h-5 w-5",
}: {
  icon: PocketIconKey;
  className?: string;
}) {
  switch (icon) {
    case "cpu":
      return <Cpu aria-hidden="true" className={className} />;
    case "music":
      return <Music aria-hidden="true" className={className} />;
    case "laptop":
      return <Laptop aria-hidden="true" className={className} />;
    case "shield":
      return <Shield aria-hidden="true" className={className} />;
    case "sparkles":
      return <Sparkles aria-hidden="true" className={className} />;
    case "wallet":
    default:
      return <Wallet aria-hidden="true" className={className} />;
  }
}

export function HabitIconBadge({
  icon,
  className = "h-4 w-4",
}: {
  icon: HabitIconKey;
  className?: string;
}) {
  switch (icon) {
    case "guitar":
      return <Guitar aria-hidden="true" className={className} />;
    case "drum":
      return <Drum aria-hidden="true" className={className} />;
    case "dumbbell":
      return <Dumbbell aria-hidden="true" className={className} />;
    case "book":
      return <BookOpen aria-hidden="true" className={className} />;
    case "sparkles":
      return <Sparkles aria-hidden="true" className={className} />;
    case "music":
    default:
      return <Music aria-hidden="true" className={className} />;
  }
}

export function GoalPocketsWorkspace({
  vault,
  usdToIdr,
  totalAssetsUsd,
  activeTimerSummary,
  onSaveVault,
  onStartHabitQuick,
  onOpenTab,
  onBannerMsg,
}: GoalPocketsWorkspaceProps) {
  const safeUsdToIdr = usdToIdr > 0 ? usdToIdr : 16250;

  // Create / Edit Pocket Form State
  const [formOpen, setFormOpen] = useState(false);
  const [editingPocketId, setEditingPocketId] = useState<string | null>(null);
  const [pocketName, setPocketName] = useState("");
  const [pocketCurrency, setPocketCurrency] = useState<"USD" | "IDR">("USD");
  const [pocketTargetInput, setPocketTargetInput] = useState("100");
  const [pocketDaysInput, setPocketDaysInput] = useState("30");
  const [pocketIcon, setPocketIcon] = useState<PocketIconKey>("cpu");
  const [pocketNotes, setPocketNotes] = useState("");
  const [savingVault, setSavingVault] = useState(false);

  // Active Pocket Deposit / Withdraw State
  const [entryMode, setEntryMode] = useState<"add" | "withdraw">("add");
  const [entryCurrency, setEntryCurrency] = useState<"USD" | "IDR">("USD");
  const [entryAmount, setEntryAmount] = useState("");
  const [entryNote, setEntryNote] = useState("");

  const activePocket = useMemo(() => {
    if (vault.pockets.length === 0) return null;
    return (
      vault.pockets.find((p) => p.id === vault.activePocketId) ??
      vault.pockets[0]
    );
  }, [vault.pockets, vault.activePocketId]);

  const pocketsSummary = useMemo(() => {
    const totalSavedUsd = vault.pockets.reduce((acc, p) => acc + p.savedUsd, 0);
    const totalTargetUsd = vault.pockets.reduce((acc, p) => acc + p.targetUsd, 0);
    const completedCount = vault.pockets.filter(
      (p) => p.savedUsd >= p.targetUsd
    ).length;
    return { totalSavedUsd, totalTargetUsd, completedCount };
  }, [vault.pockets]);

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);

  const habitTodayStats = useMemo(() => {
    return vault.habits.map((h) => {
      const todaySec = vault.habitSessions
        .filter((s) => s.habitId === h.id && s.dateKey === todayKey)
        .reduce((sum, s) => sum + s.durationSeconds, 0);
      const todayMin = Math.floor(todaySec / 60);
      const pct = Math.min(
        100,
        Math.round((todaySec / Math.max(60, h.targetMinutes * 60)) * 100)
      );
      const streak = computeHabitStreak(h, vault.habitSessions);
      const isDone = todaySec >= h.targetMinutes * 60;
      return {
        habit: h,
        todaySec,
        todayMin,
        pct,
        streak,
        isDone,
      };
    });
  }, [vault.habits, vault.habitSessions, todayKey]);

  function openNewPocketForm() {
    setEditingPocketId(null);
    setPocketName("");
    setPocketCurrency("USD");
    setPocketTargetInput("100");
    setPocketDaysInput("30");
    setPocketIcon("cpu");
    setPocketNotes("");
    setFormOpen(true);
  }

  function openEditPocketForm(pocket: GoalPocket) {
    setEditingPocketId(pocket.id);
    setPocketName(pocket.name);
    setPocketCurrency("USD");
    setPocketTargetInput(String(Math.round(pocket.targetUsd * 100) / 100));
    setPocketDaysInput(pocket.targetDays ? String(pocket.targetDays) : "");
    setPocketIcon(pocket.icon);
    setPocketNotes(pocket.notes ?? "");
    setFormOpen(true);
  }

  async function handleQuickCreateTemplate(
    tpl: (typeof STARTER_TEMPLATES)[number]
  ) {
    setSavingVault(true);
    try {
      const now = new Date().toISOString();
      const newPocket: GoalPocket = {
        id: makeVaultId("p"),
        name: tpl.name,
        targetUsd: tpl.targetUsd,
        savedUsd: 0,
        targetDays: tpl.targetDays,
        icon: tpl.icon,
        color: tpl.color,
        notes: tpl.notes,
        entries: [],
        createdAt: now,
        updatedAt: now,
      };
      const next: PersonalVaultState = {
        ...vault,
        pockets: [...vault.pockets, newPocket],
        activePocketId: newPocket.id,
      };
      await onSaveVault(next);
      onBannerMsg(
        "ok",
        `Kantong "${tpl.name}" (${fmtUsd(tpl.targetUsd)}) dibuat & dipilih jadi Fokus Hari Ini!`
      );
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal membuat kantong target"
      );
    } finally {
      setSavingVault(false);
    }
  }

  async function handleSubmitPocketForm(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = pocketName.trim();
    if (!cleanName) {
      onBannerMsg("err", "Nama kantong wajib diisi (contoh: Beli RAM)");
      return;
    }
    const rawNum = Number(pocketTargetInput);
    if (!Number.isFinite(rawNum) || rawNum <= 0) {
      onBannerMsg("err", "Nominal target harus lebih besar dari 0");
      return;
    }

    const targetUsd =
      pocketCurrency === "IDR"
        ? Math.round((rawNum / safeUsdToIdr) * 100) / 100
        : Math.round(rawNum * 100) / 100;

    if (targetUsd < 1) {
      onBannerMsg("err", "Target minimal setara $1.00");
      return;
    }

    const parsedDays = pocketDaysInput.trim()
      ? Math.max(1, Math.round(Number(pocketDaysInput)))
      : null;

    const iconOption =
      POCKET_ICON_OPTIONS.find((o) => o.key === pocketIcon) ??
      POCKET_ICON_OPTIONS[0];
    const now = new Date().toISOString();

    setSavingVault(true);
    try {
      if (editingPocketId) {
        const nextPockets = vault.pockets.map((p) =>
          p.id === editingPocketId
            ? {
                ...p,
                name: cleanName,
                targetUsd,
                targetDays: Number.isFinite(parsedDays ?? NaN)
                  ? parsedDays
                  : null,
                icon: pocketIcon,
                color: iconOption.color,
                notes: pocketNotes.trim() || null,
                updatedAt: now,
              }
            : p
        );
        await onSaveVault({
          ...vault,
          pockets: nextPockets,
        });
        onBannerMsg("ok", `Kantong "${cleanName}" diperbarui.`);
      } else {
        const created: GoalPocket = {
          id: makeVaultId("p"),
          name: cleanName,
          targetUsd,
          savedUsd: 0,
          targetDays: Number.isFinite(parsedDays ?? NaN) ? parsedDays : null,
          icon: pocketIcon,
          color: iconOption.color,
          notes: pocketNotes.trim() || null,
          entries: [],
          createdAt: now,
          updatedAt: now,
        };
        await onSaveVault({
          ...vault,
          pockets: [...vault.pockets, created],
          activePocketId: created.id,
        });
        onBannerMsg(
          "ok",
          `Kantong "${cleanName}" (${fmtUsd(targetUsd)}) siap & jadi Fokus Hari Ini!`
        );
      }
      setFormOpen(false);
      setEditingPocketId(null);
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal menyimpan kantong"
      );
    } finally {
      setSavingVault(false);
    }
  }

  async function handleSelectFocusPocket(pocketId: string) {
    if (vault.activePocketId === pocketId) return;
    const target = vault.pockets.find((p) => p.id === pocketId);
    setSavingVault(true);
    try {
      await onSaveVault({
        ...vault,
        activePocketId: pocketId,
      });
      if (target) {
        onBannerMsg("ok", `Fokus Hari Ini diganti ke "${target.name}"!`);
      }
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal memilih fokus kantong"
      );
    } finally {
      setSavingVault(false);
    }
  }

  async function handleDeletePocket(pocket: GoalPocket) {
    if (
      !window.confirm(
        `Hapus kantong "${pocket.name}" beserta riwayat tabungannya?`
      )
    ) {
      return;
    }
    setSavingVault(true);
    try {
      const remaining = vault.pockets.filter((p) => p.id !== pocket.id);
      const nextActiveId =
        vault.activePocketId === pocket.id
          ? remaining[0]?.id ?? null
          : vault.activePocketId;
      await onSaveVault({
        ...vault,
        pockets: remaining,
        activePocketId: nextActiveId,
      });
      onBannerMsg("ok", `Kantong "${pocket.name}" dihapus.`);
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal menghapus kantong"
      );
    } finally {
      setSavingVault(false);
    }
  }

  async function handleAddPocketEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!activePocket) return;

    const raw = Number(entryAmount);
    if (!Number.isFinite(raw) || raw <= 0) {
      onBannerMsg("err", "Masukkan nominal yang valid");
      return;
    }

    const deltaAbsUsd =
      entryCurrency === "IDR"
        ? Math.round((raw / safeUsdToIdr) * 100) / 100
        : Math.round(raw * 100) / 100;

    if (deltaAbsUsd <= 0) {
      onBannerMsg("err", "Nominal terlalu kecil");
      return;
    }

    const signedUsd = entryMode === "add" ? deltaAbsUsd : -deltaAbsUsd;
    const nextSaved = Math.max(
      0,
      Math.round((activePocket.savedUsd + signedUsd) * 100) / 100
    );

    const now = new Date().toISOString();
    const newEntry: GoalPocketEntry = {
      id: makeVaultId("pe"),
      amountUsd: signedUsd,
      note:
        entryNote.trim() ||
        (entryMode === "add" ? "Setor ke kantong" : "Tarik dari kantong"),
      createdAt: now,
    };

    setSavingVault(true);
    try {
      const nextPockets = vault.pockets.map((p) =>
        p.id === activePocket.id
          ? {
              ...p,
              savedUsd: nextSaved,
              entries: [newEntry, ...p.entries].slice(0, 120),
              updatedAt: now,
            }
          : p
      );
      await onSaveVault({
        ...vault,
        pockets: nextPockets,
      });
      setEntryAmount("");
      setEntryNote("");
      onBannerMsg(
        "ok",
        entryMode === "add"
          ? `+${fmtUsd(deltaAbsUsd)} berhasil masuk ke kantong "${activePocket.name}"!`
          : `${fmtUsd(deltaAbsUsd)} ditarik dari kantong "${activePocket.name}".`
      );
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal mencatat saldo kantong"
      );
    } finally {
      setSavingVault(false);
    }
  }

  async function handleDeleteEntry(pocket: GoalPocket, entryId: string) {
    const targetEntry = pocket.entries.find((e) => e.id === entryId);
    if (!targetEntry) return;

    const nextEntries = pocket.entries.filter((e) => e.id !== entryId);
    const recalculatedSaved = Math.max(
      0,
      Math.round(
        (pocket.savedUsd - targetEntry.amountUsd) * 100
      ) / 100
    );

    setSavingVault(true);
    try {
      const nextPockets = vault.pockets.map((p) =>
        p.id === pocket.id
          ? {
              ...p,
              savedUsd: recalculatedSaved,
              entries: nextEntries,
              updatedAt: new Date().toISOString(),
            }
          : p
      );
      await onSaveVault({
        ...vault,
        pockets: nextPockets,
      });
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal menghapus catatan"
      );
    } finally {
      setSavingVault(false);
    }
  }

  const activeProgressPct = activePocket
    ? Math.min(
        100,
        Math.round(
          (activePocket.savedUsd / Math.max(1, activePocket.targetUsd)) * 100
        )
      )
    : 0;
  const activeRemainingUsd = activePocket
    ? Math.max(
        0,
        Math.round((activePocket.targetUsd - activePocket.savedUsd) * 100) / 100
      )
    : 0;
  const activePaceDays = activePocket?.targetDays ?? 30;
  const activeDailySaveUsd =
    activeRemainingUsd > 0
      ? Math.round((activeRemainingUsd / Math.max(1, activePaceDays)) * 100) /
        100
      : 0;
  const activeWeeklySaveUsd = Math.round(activeDailySaveUsd * 7 * 100) / 100;

  // SVG Ring calculation
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (activeProgressPct / 100) * ringCircumference;

  return (
    <div className="space-y-6">
      {/* SECTION 1: EMPTY STATE OR HERO ACTIVE FOCUS POCKET */}
      {!activePocket ? (
        <section
          aria-label="Buat kantong target pertamamu"
          className="wallet-hero-surface rounded-2xl p-6 sm:p-7 text-white"
        >
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-[#CCFBF1]">
              <Target aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Simpel &amp; Bebas Ribet • Tanpa Harus Trading Dulu</span>
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Mau nabung buat target apa dulu hari ini?
            </h1>
            <p className="text-sm text-teal-100/90 leading-relaxed">
              Buat kantong target nyata seperti{" "}
              <strong className="text-white">Beli RAM $100</strong> atau{" "}
              <strong className="text-white">Gear Musik</strong>. Kamu bisa punya
              beberapa kantong sekaligus lalu{" "}
              <strong className="text-white">
                pilih mana yang jadi fokus hari ini
              </strong>{" "}
              biar jelas progresnya dalam Dolar ($) &amp; Rupiah (Rp).
            </p>
          </div>

          <div className="mt-6">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-200/90 mb-2.5">
              Mulai Cepat (1 Klik Contoh Kantong):
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  disabled={savingVault}
                  onClick={() => void handleQuickCreateTemplate(tpl)}
                  className="cursor-pointer group flex flex-col justify-between rounded-xl border border-white/15 bg-white/10 p-4 text-left hover:bg-white/16 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 text-[#CCFBF1]">
                      <PocketIconBadge icon={tpl.icon} className="h-4 w-4" />
                    </span>
                    <span className="rounded-full bg-emerald-400/20 px-2.5 py-0.5 text-xs font-bold tabular-nums text-emerald-200">
                      {fmtUsd(tpl.targetUsd)}
                    </span>
                  </div>
                  <div className="mt-3">
                    <p className="font-display text-base font-bold text-white group-hover:text-[#CCFBF1]">
                      {tpl.name}
                    </p>
                    <p className="mt-0.5 text-xs text-teal-100/80">
                      ≈ {formatIdr(tpl.targetUsd * safeUsdToIdr)} •{" "}
                      {tpl.targetDays} hari
                    </p>
                  </div>
                </button>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={openNewPocketForm}
                className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-[#08332E] shadow-sm hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
                <span>Buat Kantong Target Sendiri</span>
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section
          aria-label="Fokus kantong target hari ini"
          className="grid grid-cols-1 gap-4 lg:grid-cols-12"
        >
          {/* Left 7 Cols: Hero Active Focus Pocket */}
          <div className="wallet-hero-surface rounded-2xl p-5 sm:p-6 text-white lg:col-span-7 flex flex-col justify-between">
            <div>
              {/* Top Pill + Quick Focus Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-semibold text-emerald-100 ring-1 ring-inset ring-emerald-300/30">
                  <Target aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Fokus Kantong Hari Ini</span>
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditPocketForm(activePocket)}
                    className="cursor-pointer inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-teal-100 hover:bg-white/20 hover:text-white"
                  >
                    <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={openNewPocketForm}
                    className="cursor-pointer inline-flex items-center gap-1 rounded-lg bg-white text-[#08332E] px-2.5 py-1.5 text-xs font-bold hover:bg-teal-50"
                  >
                    <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Kantong Baru</span>
                  </button>
                </div>
              </div>

              {/* Quick Switcher Strip when user has multiple pockets ("daily bisa pick yg mana dlu") */}
              {vault.pockets.length > 1 ? (
                <div className="mt-3.5 flex items-center gap-1.5 overflow-x-auto pb-1">
                  <span className="shrink-0 text-[11px] font-medium text-teal-100/80 mr-1">
                    Pick Fokus:
                  </span>
                  {vault.pockets.map((p) => {
                    const isCurrent = p.id === activePocket.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={savingVault}
                        onClick={() => void handleSelectFocusPocket(p.id)}
                        className={`cursor-pointer shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          isCurrent
                            ? "bg-white text-[#08332E] shadow-xs"
                            : "bg-white/10 text-teal-100 hover:bg-white/20"
                        }`}
                      >
                        <PocketIconBadge icon={p.icon} className="h-3 w-3" />
                        <span>{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              ) : null}

              {/* Main Pocket Name + Amount + SVG Ring */}
              <div className="mt-5 flex items-center justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#CCFBF1]">
                      <PocketIconBadge
                        icon={activePocket.icon}
                        className="h-5 w-5"
                      />
                    </span>
                    <div className="min-w-0">
                      <h1 className="truncate font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                        {activePocket.name}
                      </h1>
                      {activePocket.notes ? (
                        <p className="truncate text-xs text-teal-100/80">
                          {activePocket.notes}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="pt-2">
                    <p className="text-xs font-medium text-teal-100/80">
                      Terkumpul Saat Ini
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
                      <span className="font-display text-3xl sm:text-4xl font-bold tabular-nums text-white">
                        {fmtUsd(activePocket.savedUsd)}
                      </span>
                      <span className="text-base sm:text-lg font-semibold tabular-nums text-teal-200/90">
                        / {fmtUsd(activePocket.targetUsd)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium tabular-nums text-teal-100/85">
                      ≈ {formatIdr(activePocket.savedUsd * safeUsdToIdr)} dari{" "}
                      {formatIdr(activePocket.targetUsd * safeUsdToIdr)}
                    </p>
                  </div>
                </div>

                {/* Progress Ring */}
                <div className="relative flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center">
                  <svg
                    className="h-full w-full -rotate-90"
                    viewBox="0 0 100 100"
                    aria-hidden="true"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.16)"
                      strokeWidth="9"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={ringRadius}
                      fill="none"
                      stroke="#5EEAD4"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display text-lg sm:text-xl font-bold tabular-nums text-white">
                      {activeProgressPct}%
                    </span>
                    <span className="text-[10px] font-medium text-teal-100/80">
                      progres
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Pace Breakdown Strip */}
            <div className="mt-5 grid grid-cols-3 gap-2.5 border-t border-white/15 pt-4">
              <div className="rounded-xl bg-white/10 px-3 py-2.5">
                <p className="text-[11px] text-teal-100/80">Sisa Target</p>
                <p className="mt-0.5 font-display text-sm sm:text-base font-bold tabular-nums text-white">
                  {activeRemainingUsd <= 0
                    ? "Tercapai! 🎉"
                    : fmtUsd(activeRemainingUsd)}
                </p>
                <p className="text-[10px] tabular-nums text-teal-100/75 truncate">
                  {activeRemainingUsd > 0
                    ? formatIdr(activeRemainingUsd * safeUsdToIdr)
                    : "100% komplit"}
                </p>
              </div>

              <div className="rounded-xl bg-white/10 px-3 py-2.5">
                <p className="text-[11px] text-teal-100/80">
                  Cicil Harian ({activePaceDays} hr)
                </p>
                <p className="mt-0.5 font-display text-sm sm:text-base font-bold tabular-nums text-emerald-200">
                  {fmtUsd(activeDailySaveUsd)}
                  <span className="text-[11px] font-normal text-teal-100/80">
                    /hr
                  </span>
                </p>
                <p className="text-[10px] tabular-nums text-teal-100/75 truncate">
                  ≈ {formatIdr(activeDailySaveUsd * safeUsdToIdr)}
                </p>
              </div>

              <div className="rounded-xl bg-white/10 px-3 py-2.5">
                <p className="text-[11px] text-teal-100/80">Cicil Mingguan</p>
                <p className="mt-0.5 font-display text-sm sm:text-base font-bold tabular-nums text-white">
                  {fmtUsd(activeWeeklySaveUsd)}
                  <span className="text-[11px] font-normal text-teal-100/80">
                    /mgg
                  </span>
                </p>
                <p className="text-[10px] tabular-nums text-teal-100/75 truncate">
                  ≈ {formatIdr(activeWeeklySaveUsd * safeUsdToIdr)}
                </p>
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Quick Top-Up / Withdraw into Active Focus Pocket */}
          <div className="wallet-card rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Isi / Tarik Fokus Kantong
                  </h2>
                  <p className="text-xs text-slate-500">
                    Masuk ke{" "}
                    <strong className="text-slate-700">
                      {activePocket.name}
                    </strong>{" "}
                    (kurs Rp {Math.round(safeUsdToIdr).toLocaleString("id-ID")}
                    /$)
                  </p>
                </div>

                <div className="flex rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setEntryMode("add")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      entryMode === "add"
                        ? "bg-[#0F766E] text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    + Isi
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntryMode("withdraw")}
                    className={`cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      entryMode === "withdraw"
                        ? "bg-amber-600 text-white"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    - Tarik
                  </button>
                </div>
              </div>

              <form onSubmit={handleAddPocketEntry} className="mt-4 space-y-3">
                <div className="flex gap-2">
                  <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEntryCurrency("USD");
                        setEntryAmount("");
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                        entryCurrency === "USD"
                          ? "bg-white text-[#0F766E] shadow-2xs"
                          : "text-slate-500"
                      }`}
                    >
                      $ USD
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEntryCurrency("IDR");
                        setEntryAmount("");
                      }}
                      className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-bold ${
                        entryCurrency === "IDR"
                          ? "bg-white text-[#0F766E] shadow-2xs"
                          : "text-slate-500"
                      }`}
                    >
                      Rp IDR
                    </button>
                  </div>

                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={entryAmount}
                    onChange={(e) => setEntryAmount(e.target.value)}
                    placeholder={
                      entryCurrency === "USD"
                        ? "Nominal $ (mis. 10)"
                        : "Nominal Rp (mis. 150000)"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                  />
                </div>

                {/* Quick Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {entryCurrency === "USD"
                    ? [5, 10, 25, 50].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setEntryAmount(String(amt))}
                          className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 hover:border-[#0F766E]/40 hover:bg-[#F0FDFA] hover:text-[#0F766E]"
                        >
                          {entryMode === "add" ? "+" : "-"}${amt}
                        </button>
                      ))
                    : [50_000, 100_000, 250_000, 500_000].map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setEntryAmount(String(amt))}
                          className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 hover:border-[#0F766E]/40 hover:bg-[#F0FDFA] hover:text-[#0F766E]"
                        >
                          {entryMode === "add" ? "+" : "-"}Rp{" "}
                          {amt / 1000}rb
                        </button>
                      ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={entryNote}
                    onChange={(e) => setEntryNote(e.target.value)}
                    placeholder="Catatan singkat (opsional)"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#0F766E] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingVault}
                    className={`cursor-pointer shrink-0 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors disabled:opacity-50 ${
                      entryMode === "add"
                        ? "bg-[#0F766E] hover:bg-[#115E59]"
                        : "bg-amber-600 hover:bg-amber-700"
                    }`}
                  >
                    {entryMode === "add" ? "Simpan" : "Tarik"}
                  </button>
                </div>
              </form>
            </div>

            {/* Recent Pocket History */}
            <div className="mt-4 border-t border-slate-100 pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Riwayat Terakhir ({activePocket.entries.length})
              </p>
              {activePocket.entries.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-400">
                  Belum ada setoran di kantong ini. Yuk mulai cicil!
                </p>
              ) : (
                <ul className="mt-1.5 max-h-28 space-y-1.5 overflow-y-auto pr-1">
                  {activePocket.entries.slice(0, 5).map((ent) => (
                    <li
                      key={ent.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="truncate text-slate-600">
                        {ent.note}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-bold tabular-nums ${
                            ent.amountUsd >= 0
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }`}
                        >
                          {fmtUsd(ent.amountUsd, true)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteEntry(activePocket, ent.id)
                          }
                          aria-label="Hapus catatan ini"
                          className="cursor-pointer text-slate-300 hover:text-red-600"
                        >
                          <X aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* INLINE MODAL / DRAWER CARD FOR CREATING OR EDITING A POCKET */}
      {formOpen ? (
        <section
          aria-label={
            editingPocketId ? "Edit kantong target" : "Buat kantong target baru"
          }
          className="wallet-card rounded-2xl border-2 border-[#0F766E]/30 bg-white p-5 shadow-md"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {editingPocketId
                  ? "Edit Kantong Target"
                  : "Buat Kantong Target Baru"}
              </h2>
              <p className="text-xs text-slate-500">
                Contoh: Beli RAM $100, Upgrade Monitor, Senar &amp; Stik Drum,
                dll.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>

          <form
            onSubmit={handleSubmitPocketForm}
            className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Target Kantong
              </label>
              <input
                type="text"
                required
                value={pocketName}
                onChange={(e) => setPocketName(e.target.value)}
                placeholder="Misal: Beli RAM 32GB"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nominal Target
              </label>
              <div className="flex gap-1.5">
                <select
                  value={pocketCurrency}
                  onChange={(e) =>
                    setPocketCurrency(e.target.value as "USD" | "IDR")
                  }
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-700"
                >
                  <option value="USD">$ USD</option>
                  <option value="IDR">Rp IDR</option>
                </select>
                <input
                  type="number"
                  step="any"
                  min="1"
                  required
                  value={pocketTargetInput}
                  onChange={(e) => setPocketTargetInput(e.target.value)}
                  placeholder={pocketCurrency === "USD" ? "100" : "1625000"}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold tabular-nums text-slate-900 focus:border-[#0F766E] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Target Waktu (Hari • Opsional)
              </label>
              <input
                type="number"
                min="1"
                max="3650"
                value={pocketDaysInput}
                onChange={(e) => setPocketDaysInput(e.target.value)}
                placeholder="30"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Singkat
              </label>
              <input
                type="text"
                value={pocketNotes}
                onChange={(e) => setPocketNotes(e.target.value)}
                placeholder="Misal: DDR5 Dual Channel"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-[#0F766E] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Pilih Ikon Kantong
              </span>
              <div className="flex flex-wrap gap-2">
                {POCKET_ICON_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setPocketIcon(opt.key)}
                    className={`cursor-pointer inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      pocketIcon === opt.key
                        ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <PocketIconBadge icon={opt.key} className="h-3.5 w-3.5" />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-end justify-end gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="cursor-pointer rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingVault}
                className="cursor-pointer rounded-xl bg-[#0F766E] px-4 py-2 text-xs font-bold text-white hover:bg-[#115E59] disabled:opacity-50"
              >
                {editingPocketId ? "Simpan Perubahan" : "Buat & Jadikan Fokus"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {/* SECTION 2: ALL POCKETS GRID ("daily bisa pick yg mana dlu") */}
      {vault.pockets.length > 0 ? (
        <section
          aria-label="Daftar semua kantong target"
          className="wallet-card rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Semua Kantong Target ({vault.pockets.length})
              </h2>
              <p className="text-xs text-slate-500">
                Pilih kantong mana yang mau kamu kejar dulu hari ini • Total
                terkumpul{" "}
                <strong className="text-slate-700 tabular-nums">
                  {fmtUsd(pocketsSummary.totalSavedUsd)}
                </strong>{" "}
                dari{" "}
                <span className="tabular-nums">
                  {fmtUsd(pocketsSummary.totalTargetUsd)}
                </span>{" "}
                ({pocketsSummary.completedCount} selesai)
              </p>
            </div>

            <button
              type="button"
              onClick={openNewPocketForm}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#0F766E]/30 bg-[#F0FDFA] px-3.5 py-2 text-xs font-bold text-[#0F766E] hover:bg-[#CCFBF1]/60"
            >
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Tambah Kantong</span>
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {vault.pockets.map((pocket) => {
              const isFocus = activePocket?.id === pocket.id;
              const pct = Math.min(
                100,
                Math.round(
                  (pocket.savedUsd / Math.max(1, pocket.targetUsd)) * 100
                )
              );
              const isComplete = pocket.savedUsd >= pocket.targetUsd;

              return (
                <div
                  key={pocket.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                    isFocus
                      ? "border-[#0F766E] bg-[#F0FDFA]/50 ring-2 ring-[#0F766E]/15"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                          style={{ backgroundColor: pocket.color || "#0F766E" }}
                        >
                          <PocketIconBadge
                            icon={pocket.icon}
                            className="h-4 w-4"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-bold text-slate-900">
                            {pocket.name}
                          </p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            Target {fmtUsd(pocket.targetUsd)} (
                            {formatIdr(pocket.targetUsd * safeUsdToIdr)})
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditPocketForm(pocket)}
                          aria-label={`Edit ${pocket.name}`}
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePocket(pocket)}
                          aria-label={`Hapus ${pocket.name}`}
                          className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="mt-3.5 space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs tabular-nums">
                        <span className="font-bold text-slate-900">
                          {fmtUsd(pocket.savedUsd)}
                        </span>
                        <span
                          className={`font-semibold ${
                            isComplete ? "text-emerald-700" : "text-slate-500"
                          }`}
                        >
                          {pct}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: isComplete
                              ? "#059669"
                              : pocket.color || "#0F766E",
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    {isFocus ? (
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
                        <CheckCircle2
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0"
                        />
                        <span>Fokus Hari Ini</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={savingVault}
                        onClick={() => void handleSelectFocusPocket(pocket.id)}
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F766E]"
                      >
                        <Target aria-hidden="true" className="h-3.5 w-3.5" />
                        <span>Pick Jadi Fokus</span>
                      </button>
                    )}

                    {pocket.targetDays ? (
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {pocket.targetDays} hari
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* SECTION 3: DAILY HABIT QUICK LAUNCHER (GITAR & DRUM 30M) + KAS & ASET SUMMARY */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Daily Habit Routine Quick Card */}
        <section
          aria-label="Rutinitas harian gitar dan drum"
          className="wallet-card rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Rutinitas Harian (Gitar &amp; Drum)
              </h2>
              <p className="text-xs text-slate-500">
                Dilengkapi timer hitung mundur, tombol pause, riwayat sesi &amp;
                kalender otomatis
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab("habits")}
              className="cursor-pointer inline-flex items-center gap-1 text-xs font-bold text-[#0F766E] hover:underline"
            >
              <span>Buka Studio &amp; Kalender</span>
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>

          {activeTimerSummary ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0F766E]/30 bg-[#F0FDFA] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E]">
                <Clock aria-hidden="true" className="h-4 w-4 animate-pulse" />
                <span>
                  Sesi Aktif: <strong>{activeTimerSummary.habitName}</strong> •{" "}
                  <span className="font-mono font-bold tabular-nums">
                    {activeTimerSummary.formattedClock}
                  </span>{" "}
                  ({activeTimerSummary.isRunning ? "Berjalan" : "Di-pause"})
                </span>
              </div>
              <button
                type="button"
                onClick={() => onOpenTab("habits")}
                className="cursor-pointer rounded-lg bg-[#0F766E] px-3 py-1 text-xs font-bold text-white hover:bg-[#115E59]"
              >
                Lanjutkan Sesi
              </button>
            </div>
          ) : null}

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {habitTodayStats.map(
              ({ habit, todayMin, pct, streak, isDone }) => (
                <div
                  key={habit.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 ${
                    isDone
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                          style={{ backgroundColor: habit.color || "#0F766E" }}
                        >
                          <HabitIconBadge icon={habit.icon} />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {habit.name}
                          </p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            {todayMin} / {habit.targetMinutes} menit hari ini
                          </p>
                        </div>
                      </div>

                      {streak > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-800">
                          <Flame aria-hidden="true" className="h-3 w-3" />
                          {streak}h
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isDone
                            ? "#059669"
                            : habit.color || "#0F766E",
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {habit.reminderEnabled
                        ? `Pengingat ${habit.reminderTime}`
                        : "Pengingat mati"}
                    </span>

                    <button
                      type="button"
                      onClick={() => onStartHabitQuick(habit.id)}
                      className={`cursor-pointer inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        isDone
                          ? "border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50"
                          : "bg-[#0F766E] text-white hover:bg-[#115E59]"
                      }`}
                    >
                      <Play aria-hidden="true" className="h-3 w-3" />
                      <span>
                        {isDone
                          ? "Tambah Sesi"
                          : `Mulai ${habit.targetMinutes}m`}
                      </span>
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        </section>

        {/* Wallet & Optional Trading Mode Bridge */}
        <section
          aria-label="Ringkasan kas, aset dan mode trading"
          className="wallet-card rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Saldo Kas &amp; Aset Live
              </span>
              <span className="rounded-full bg-[#F0FDFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E]">
                CoinGecko Realtime
              </span>
            </div>
            <p className="mt-2 font-display text-2xl font-bold tabular-nums text-slate-900">
              {fmtUsd(totalAssetsUsd)}
            </p>
            <p className="text-xs font-medium tabular-nums text-slate-500">
              ≈ {formatIdr(totalAssetsUsd * safeUsdToIdr)}
            </p>

            <button
              type="button"
              onClick={() => onOpenTab("wallet")}
              className="mt-3 cursor-pointer inline-flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800 hover:border-[#0F766E]/40 hover:bg-[#F0FDFA]"
            >
              <span>Catat Uang Masuk / Keluar &amp; Aset Crypto/Fiat</span>
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-3.5">
            <p className="text-xs font-semibold text-slate-700">
              Belum mulai trading? Tenang!
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed">
              Semua fitur Jurnal CEX, Kalkulator Risiko ($), &amp; Voucher tetap
              utuh dan disimpan rapi di tab <strong>Mode Trading</strong>.
            </p>
            <button
              type="button"
              onClick={() => onOpenTab("trading")}
              className="mt-2 cursor-pointer inline-flex items-center gap-1 text-xs font-bold text-[#0F766E] hover:underline"
            >
              <span>Lihat Mode Trading</span>
              <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
