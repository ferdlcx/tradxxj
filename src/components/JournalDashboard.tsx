"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { computeDashboardAnalytics } from "@/lib/pnl";
import { MARGIN_SOURCE_META } from "@/lib/exchanges";
import type {
  Cashflow,
  CashflowType,
  CexAccount,
  MarginSource,
  Trade,
  Voucher,
} from "@/lib/types";
import { EquityChart } from "./EquityChart";
import { AccountModal } from "./AccountModal";
import { TradeModal } from "./TradeModal";
import { CsvImportModal } from "./CsvImportModal";
import { VoucherModal } from "./VoucherModal";
import {
  TrendingUp,
  Wallet,
  Ticket,
  Award,
  Plus,
  RefreshCw,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  BookOpen,
  Trash2,
  LogOut,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  CheckCircle2,
  Settings2,
  Loader2,
  Rocket,
} from "lucide-react";

interface JournalDashboardProps {
  userEmail: string;
  initialAccounts: CexAccount[];
  initialVouchers: Voucher[];
  initialTrades: Trade[];
  initialCashflows: Cashflow[];
}

type ActiveTab = "overview" | "trades" | "vouchers" | "cex";

function fmtUsd(val: number, withPlus = true): string {
  const sign = val > 0 ? (withPlus ? "+" : "") : val < 0 ? "-" : "";
  return `${sign}$${Math.abs(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function JournalDashboard({
  initialAccounts,
  initialVouchers,
  initialTrades,
  initialCashflows,
}: JournalDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("all");
  const [marginFilter, setMarginFilter] = useState<"all" | "real" | "voucher">(
    "all"
  );
  const [searchSymbol, setSearchSymbol] = useState("");

  // Modals
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<CexAccount | null>(null);
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);

  // Sync & quick action state
  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);
  const [syncSymbolsHint, setSyncSymbolsHint] = useState(
    "BTC/USDT:USDT, ETH/USDT:USDT, SOL/USDT:USDT"
  );
  const [bannerMsg, setBannerMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [seedingPresets, setSeedingPresets] = useState(false);

  // Cashflow quick form
  const [cfAccountId, setCfAccountId] = useState(
    initialAccounts[0]?.id ?? ""
  );
  const [cfType, setCfType] = useState<CashflowType>("deposit");
  const [cfAmount, setCfAmount] = useState("");
  const [cfNotes, setCfNotes] = useState("");
  const [cfLoading, setCfLoading] = useState(false);

  const refreshData = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  const accountMap = useMemo(
    () => new Map(initialAccounts.map((a) => [a.id, a])),
    [initialAccounts]
  );

  const analytics = useMemo(
    () =>
      computeDashboardAnalytics({
        trades: initialTrades,
        accounts: initialAccounts,
        vouchers: initialVouchers,
        cashflows: initialCashflows,
        filterAccountId: selectedAccountId,
      }),
    [
      initialTrades,
      initialAccounts,
      initialVouchers,
      initialCashflows,
      selectedAccountId,
    ]
  );

  const visibleTrades = useMemo(() => {
    return initialTrades.filter((t) => {
      if (selectedAccountId !== "all" && t.account_id !== selectedAccountId) {
        return false;
      }
      if (marginFilter === "real" && t.margin_source !== "real") {
        return false;
      }
      if (marginFilter === "voucher" && t.margin_source === "real") {
        return false;
      }
      if (
        searchSymbol.trim() &&
        !t.symbol.toLowerCase().includes(searchSymbol.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [initialTrades, selectedAccountId, marginFilter, searchSymbol]);

  async function handleQuickStarter5Cex() {
    setSeedingPresets(true);
    setBannerMsg(null);
    const starterList = [
      {
        exchangeId: "bybit",
        exchangeName: "Bybit",
        accountLabel: "Bybit Main",
        defaultMarginSource: "real",
      },
      {
        exchangeId: "binance",
        exchangeName: "Binance",
        accountLabel: "Binance Futures",
        defaultMarginSource: "real",
      },
      {
        exchangeId: "gateio",
        exchangeName: "Gate.io",
        accountLabel: "Gate.io Promo",
        defaultMarginSource: "loss_rebate",
      },
      {
        exchangeId: "weex",
        exchangeName: "WEEX",
        accountLabel: "WEEX Bonus Voucher",
        defaultMarginSource: "trial_fund",
      },
      {
        exchangeId: "bitget",
        exchangeName: "Bitget",
        accountLabel: "Bitget Futures",
        defaultMarginSource: "real",
      },
    ];

    try {
      await Promise.all(
        starterList.map((item) =>
          fetch("/api/accounts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(item),
          })
        )
      );
      setBannerMsg({
        type: "ok",
        text: "5 Akun CEX (Bybit, Binance, Gate.io, WEEX, Bitget) berhasil dibuat! Kamu bisa langsung catat trade atau tambah CEX lain.",
      });
      refreshData();
    } catch {
      setBannerMsg({
        type: "err",
        text: "Gagal membuat akun starter otomatis.",
      });
    } finally {
      setSeedingPresets(false);
    }
  }

  async function handleSyncApi(acc: CexAccount) {
    setSyncingAccountId(acc.id);
    setBannerMsg(null);
    try {
      const symbols = syncSymbolsHint
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/cex/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: acc.id,
          symbols,
          daysBack: 30,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Sync gagal");
      }
      setBannerMsg({ type: "ok", text: json.message });
      refreshData();
    } catch (err) {
      setBannerMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal sinkronisasi API",
      });
    } finally {
      setSyncingAccountId(null);
    }
  }

  async function handleCycleTradeMargin(trade: Trade) {
    const order: MarginSource[] = [
      "real",
      "trial_fund",
      "loss_rebate",
      "fee_rebate",
    ];
    const next =
      order[(order.indexOf(trade.margin_source) + 1) % order.length] || "real";

    const res = await fetch("/api/trades", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: trade.id,
        marginSource: next,
      }),
    });
    if (res.ok) {
      refreshData();
    }
  }

  async function handleDeleteTrade(id: string) {
    const res = await fetch(`/api/trades?id=${id}`, { method: "DELETE" });
    if (res.ok) refreshData();
  }

  async function handleDeleteVoucher(id: string) {
    const res = await fetch(`/api/vouchers?id=${id}`, { method: "DELETE" });
    if (res.ok) refreshData();
  }

  async function handleDeleteAccount(id: string) {
    if (
      !window.confirm(
        "Hapus akun CEX ini beserta seluruh trade & voucher di dalamnya?"
      )
    ) {
      return;
    }
    const res = await fetch(`/api/accounts?id=${id}`, { method: "DELETE" });
    if (res.ok) {
      if (selectedAccountId === id) setSelectedAccountId("all");
      refreshData();
    }
  }

  async function handleAddCashflow(e: React.FormEvent) {
    e.preventDefault();
    const targetAcc = cfAccountId || initialAccounts[0]?.id;
    if (!targetAcc || !cfAmount) return;
    setCfLoading(true);
    try {
      const res = await fetch("/api/cashflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: targetAcc,
          flowType: cfType,
          amount: Number(cfAmount),
          isRealMoney: true,
          notes: cfNotes,
        }),
      });
      if (res.ok) {
        setCfAmount("");
        setCfNotes("");
        refreshData();
      }
    } finally {
      setCfLoading(false);
    }
  }

  return (
    <div className="min-h-screen pb-24 sm:pb-12 bg-[#070b12]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070b12]/90 backdrop-blur-xl">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm sm:text-base text-white tracking-tight">
                  TradxxJ
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  Multi-CEX + Voucher
                </span>
                {isPending ? (
                  <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
                ) : null}
              </div>
              <p className="text-[11px] text-slate-400 truncate max-w-[180px] sm:max-w-xs">
                Private Key Vault • Active
              </p>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden md:flex items-center gap-1 p-1 rounded-xl bg-slate-900/90 border border-slate-800">
            {(
              [
                { id: "overview", label: "Overview" },
                { id: "trades", label: `Jurnal (${initialTrades.length})` },
                {
                  id: "vouchers",
                  label: `Voucher (${initialVouchers.filter((v) => v.status === "active").length})`,
                },
                { id: "cex", label: `Akun CEX (${initialAccounts.length})` },
              ] as { id: ActiveTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTab === t.id
                    ? "bg-emerald-500 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-semibold text-emerald-300 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Multi-Paste / AI</span>
            </button>

            <button
              type="button"
              onClick={() => setTradeModalOpen(true)}
              disabled={initialAccounts.length === 0}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-xs font-bold text-slate-950 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Trade</span>
            </button>

            <form action="/auth/signout" method="post">
              <button
                type="submit"
                title="Keluar"
                className="p-2 rounded-xl border border-slate-800 bg-slate-900/80 text-slate-400 hover:text-rose-400 hover:border-rose-500/30 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Horizontal Scrollable CEX Filter Strip */}
        <div className="mx-auto max-w-6xl px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedAccountId("all")}
            className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium border transition cursor-pointer ${
              selectedAccountId === "all"
                ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                : "border-slate-800 bg-slate-900/70 text-slate-400 hover:text-white"
            }`}
          >
            Semua CEX ({initialAccounts.length})
          </button>

          {initialAccounts.map((acc) => {
            const active = selectedAccountId === acc.id;
            return (
              <button
                key={acc.id}
                type="button"
                onClick={() => setSelectedAccountId(acc.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border transition cursor-pointer ${
                  active
                    ? "border-white/40 bg-slate-800 text-white"
                    : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: acc.color }}
                />
                <span>{acc.account_label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setEditingAccount(null);
              setAccountModalOpen(true);
            }}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border border-dashed border-slate-700 text-slate-300 hover:border-emerald-500 hover:text-emerald-300 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Akun CEX</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-5 space-y-5">
        {/* Feedback Banner */}
        {bannerMsg ? (
          <div
            className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
              bannerMsg.type === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            <span>{bannerMsg.text}</span>
            <button
              type="button"
              onClick={() => setBannerMsg(null)}
              className="text-slate-400 hover:text-white font-bold"
            >
              ✕
            </button>
          </div>
        ) : null}

        {/* Expiring Voucher Alert */}
        {analytics.expiringSoonVouchers.length > 0 ? (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-200">
              <span className="font-bold">Voucher Segera Hangus: </span>
              {analytics.expiringSoonVouchers.map((v, i) => {
                const acc = accountMap.get(v.account_id);
                const rem = Math.max(0, Number(v.amount) - Number(v.used_amount));
                return (
                  <span key={v.id}>
                    {i > 0 ? " • " : ""}
                    {acc?.exchange_name} {v.title} (Sisa ${rem.toFixed(2)}, exp{" "}
                    {v.expires_at?.slice(0, 10)})
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}

        {/* First-time Onboarding Card when 0 CEX accounts exist */}
        {initialAccounts.length === 0 ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/30 p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Rocket className="w-6 h-6" />
            </div>
            <div className="max-w-lg mx-auto space-y-1.5">
              <h2 className="text-lg font-bold text-white">
                Siap Tracking Multi-CEX &amp; Bonus Voucher!
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Buat 5 akun CEX populer sekaligus dalam 1 klik (Bybit, Binance,
                Gate.io, WEEX Bonus, Bitget), atau tambahkan akun CEX pilihanmu
                sendiri satu per satu.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={seedingPresets}
                onClick={handleQuickStarter5Cex}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
              >
                {seedingPresets ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Layers className="w-4 h-4" />
                )}
                <span>
                  1-Klik Setup: Bybit + Binance + Gate.io + WEEX + Bitget
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCsvModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-xs font-semibold text-amber-300 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Langsung Multi-Paste / SS AI</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingAccount(null);
                  setAccountModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-950 hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Manual</span>
              </button>
            </div>
          </div>
        ) : null}

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" ? (
          <div className="space-y-5">
            {/* 4 Hero Dual-PnL Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Card 1: Real Wallet Net PnL */}
              <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>Real Cashflow PnL</span>
                  <Wallet className="w-4 h-4 text-emerald-400" />
                </div>
                <div
                  className={`text-xl sm:text-2xl font-bold font-mono ${
                    analytics.totalRealNetPnl >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {fmtUsd(analytics.totalRealNetPnl)}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Equity Asli:</span>
                  <span className="font-mono text-slate-200">
                    {fmtUsd(analytics.totalRealEquity, false)}
                  </span>
                </div>
              </div>

              {/* Card 2: Voucher Harvest & Shield */}
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4">
                <div className="flex items-center justify-between text-xs text-amber-200/80 mb-2">
                  <span>Cuan Cair dr Voucher</span>
                  <Ticket className="w-4 h-4 text-amber-400" />
                </div>
                <div className="text-xl sm:text-2xl font-bold font-mono text-amber-300">
                  {fmtUsd(analytics.realProfitFromVouchers)}
                </div>
                <div className="mt-1.5 text-[11px] text-amber-200/70 flex items-center justify-between">
                  <span>Loss Diselamatkan:</span>
                  <span className="font-mono text-amber-200">
                    {fmtUsd(analytics.totalLossSavedByVouchers)}
                  </span>
                </div>
              </div>

              {/* Card 3: Pure Trading Skill PnL */}
              <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>Pure Skill PnL (Raw)</span>
                  <Award className="w-4 h-4 text-sky-400" />
                </div>
                <div
                  className={`text-xl sm:text-2xl font-bold font-mono ${
                    analytics.totalRawNetPnl >= 0
                      ? "text-sky-400"
                      : "text-rose-400"
                  }`}
                >
                  {fmtUsd(analytics.totalRawNetPnl)}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Winrate Murni:</span>
                  <span className="font-mono text-slate-200">
                    {analytics.skillWinRate}% • PF {analytics.skillProfitFactor}
                  </span>
                </div>
              </div>

              {/* Card 4: Active Bonus & Drawdown Comparison */}
              <div className="rounded-2xl border border-slate-800/90 bg-slate-900/70 p-4">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
                  <span>Sisa Voucher Aktif</span>
                  <Layers className="w-4 h-4 text-violet-400" />
                </div>
                <div className="text-xl sm:text-2xl font-bold font-mono text-violet-300">
                  {fmtUsd(analytics.activeVoucherRemaining, false)}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Real Max DD:</span>
                  <span className="font-mono text-slate-200">
                    {fmtUsd(-analytics.realMaxDrawdown)} (Raw:{" "}
                    {fmtUsd(-analytics.skillMaxDrawdown)})
                  </span>
                </div>
              </div>
            </div>

            {/* Equity Curve Section */}
            <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Kurva Ekuitas: Uang Asli vs Performa Strategi Murni
                  </h2>
                  <p className="text-xs text-slate-400">
                    Selisih kedua garis menunjukkan seberapa efektif kamu
                    memanfaatkan bonus voucher CEX tanpa mengorbankan modal asli
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVoucherModalOpen(true)}
                    disabled={initialAccounts.length === 0}
                    className="px-3 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-semibold hover:bg-amber-500/20 disabled:opacity-40 cursor-pointer"
                  >
                    + Voucher Baru
                  </button>
                </div>
              </div>
              <EquityChart points={analytics.equityCurve} />
            </div>

            {/* Multi-CEX Breakdown Grid */}
            <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4 sm:p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Performa per Akun CEX ({analytics.byAccount.length} Sumber)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Ringkasan Real PnL, Skill PnL, dan profit voucher di setiap
                    exchange
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("cex")}
                  className="text-xs text-emerald-400 hover:underline cursor-pointer"
                >
                  Kelola &amp; Sync API →
                </button>
              </div>

              {analytics.byAccount.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Belum ada akun CEX terdaftar.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {analytics.byAccount.map((item) => {
                    const accObj = accountMap.get(item.accountId);
                    return (
                      <div
                        key={item.accountId}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {item.accountLabel}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {item.exchangeName} • {item.tradeCount} trade (
                                {item.winRate}% WR)
                              </div>
                            </div>
                          </div>

                          {item.hasApi && accObj ? (
                            <button
                              type="button"
                              disabled={syncingAccountId === item.accountId}
                              onClick={() => handleSyncApi(accObj)}
                              title="Sync Read-Only API"
                              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 text-emerald-400 hover:bg-slate-800 cursor-pointer"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                  syncingAccountId === item.accountId
                                    ? "animate-spin"
                                    : ""
                                }`}
                              />
                            </button>
                          ) : null}
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 text-[11px] pt-2 border-t border-slate-800/80">
                          <div>
                            <div className="text-slate-500">Real PnL</div>
                            <div
                              className={`font-mono font-bold ${
                                item.realNetPnl >= 0
                                  ? "text-emerald-400"
                                  : "text-rose-400"
                              }`}
                            >
                              {fmtUsd(item.realNetPnl)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Skill PnL</div>
                            <div
                              className={`font-mono font-semibold ${
                                item.rawNetPnl >= 0
                                  ? "text-slate-200"
                                  : "text-rose-300"
                              }`}
                            >
                              {fmtUsd(item.rawNetPnl)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500">Voucher Shield</div>
                            <div className="font-mono font-semibold text-amber-300">
                              +{fmtUsd(item.voucherSaved, false)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* TAB 2: TRADES JOURNAL */}
        {activeTab === "trades" ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: "Semua Margin" },
                    { id: "real", label: "Uang Asli Saja" },
                    { id: "voucher", label: "Pakai Voucher / Bonus" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMarginFilter(f.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                      marginFilter === f.id
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-slate-950 text-slate-400 border border-slate-800 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <input
                  type="text"
                  value={searchSymbol}
                  onChange={(e) => setSearchSymbol(e.target.value)}
                  placeholder="Cari pair (BTC, SOL...)"
                  className="flex-1 sm:w-48 rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(true)}
                  className="px-3 py-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-300 font-semibold cursor-pointer"
                >
                  Multi-Paste / AI
                </button>
              </div>
            </div>

            {visibleTrades.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 p-10 text-center">
                <p className="text-sm font-medium text-slate-300">
                  Belum ada catatan trade pada filter ini
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Klik tombol + Catat Trade, Import CSV, atau Sync API Read-Only.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {visibleTrades.map((tr) => {
                  const acc = accountMap.get(tr.account_id);
                  const meta =
                    MARGIN_SOURCE_META[tr.margin_source] ??
                    MARGIN_SOURCE_META.real;
                  const realPnl = Number(tr.real_net_pnl) || 0;
                  const rawPnl = Number(tr.raw_net_pnl) || 0;
                  const saved = Number(tr.voucher_absorbed_loss) || 0;

                  return (
                    <div
                      key={tr.id}
                      className="rounded-xl border border-slate-800/90 bg-slate-900/65 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 p-2 rounded-xl ${
                            tr.side === "long"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-rose-500/15 text-rose-400"
                          }`}
                        >
                          {tr.side === "long" ? (
                            <ArrowUpRight className="w-4 h-4" />
                          ) : (
                            <ArrowDownRight className="w-4 h-4" />
                          )}
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-bold text-sm text-white">
                              {tr.symbol}
                            </span>
                            <span
                              className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                tr.side === "long"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : "bg-rose-500/15 text-rose-300"
                              }`}
                            >
                              {tr.side} {Number(tr.leverage)}x
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCycleTradeMargin(tr)}
                              title="Klik untuk ganti tipe margin (otomatis hitung ulang Real PnL)"
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer ${meta.badgeClass}`}
                            >
                              {meta.shortLabel} ↻
                            </button>
                            {tr.setup_tag ? (
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[10px]">
                                {tr.setup_tag}
                              </span>
                            ) : null}
                          </div>

                          <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{
                                  backgroundColor: acc?.color || "#10b981",
                                }}
                              />
                              {acc?.account_label || "CEX"}
                            </span>
                            <span>•</span>
                            <span>
                              {new Date(
                                tr.closed_at || tr.opened_at
                              ).toLocaleString("id-ID", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </span>
                            <span className="uppercase text-[10px] px-1.5 rounded bg-slate-950 border border-slate-800 text-slate-500">
                              {tr.source}
                            </span>
                          </div>

                          {tr.notes ? (
                            <p className="text-xs text-slate-300 mt-1.5 italic">
                              &ldquo;{tr.notes}&rdquo;
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800/70">
                        <div className="text-left sm:text-right">
                          <div className="text-[10px] uppercase text-slate-400">
                            Real Cash Impact
                          </div>
                          <div
                            className={`text-sm sm:text-base font-bold font-mono ${
                              realPnl > 0
                                ? "text-emerald-400"
                                : realPnl < 0
                                  ? "text-rose-400"
                                  : "text-slate-200"
                            }`}
                          >
                            {fmtUsd(realPnl)}
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            Raw: {fmtUsd(rawPnl)}
                            {saved > 0 ? (
                              <span className="text-amber-300">
                                {" "}
                                (Shield +{fmtUsd(saved, false)})
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteTrade(tr.id)}
                          title="Hapus trade"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}

        {/* TAB 3: VOUCHERS & CASHFLOW */}
        {activeTab === "vouchers" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Vouchers Inventory */}
            <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/65 p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Inventori Bonus &amp; Trial Fund Voucher
                  </h2>
                  <p className="text-xs text-slate-400">
                    Daftar voucher aktif di seluruh CEX beserta sisa saldo
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setVoucherModalOpen(true)}
                  disabled={initialAccounts.length === 0}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  + Tambah Voucher
                </button>
              </div>

              {initialVouchers.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  Belum ada voucher dicatat. Tambahkan Trial Fund atau Loss
                  Cover voucher agar kuota dan masa aktifnya terpantau.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {initialVouchers.map((v) => {
                    const acc = accountMap.get(v.account_id);
                    const total = Number(v.amount) || 0;
                    const used = Number(v.used_amount) || 0;
                    const rem = Math.max(0, total - used);
                    const pctUsed =
                      total > 0 ? Math.min(100, (used / total) * 100) : 0;

                    return (
                      <div
                        key={v.id}
                        className="rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white">
                                {v.title}
                              </span>
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-300">
                                {v.voucher_type} ({v.coverage_pct}%)
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {acc?.exchange_name} ({acc?.account_label})
                              {v.expires_at
                                ? ` • Exp: ${v.expires_at.slice(0, 10)}`
                                : ""}
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right font-mono">
                              <div className="text-xs font-bold text-amber-300">
                                Sisa ${rem.toFixed(2)}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                dari ${total.toFixed(2)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteVoucher(v.id)}
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-400 rounded-full"
                            style={{ width: `${100 - pctUsed}%` }}
                          />
                        </div>

                        {v.notes ? (
                          <div className="text-[11px] text-slate-400">
                            Syarat: {v.notes}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Real Cashflow Ledger (Deposit / Withdraw / Bonus Claim) */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 sm:p-5 space-y-4">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Mutasi Dompet Uang Asli
                </h2>
                <p className="text-xs text-slate-400">
                  Catat Deposit, WD Profit Voucher, atau Penarikan ke Bank/Wallet
                </p>
              </div>

              <form onSubmit={handleAddCashflow} className="space-y-2.5">
                <select
                  value={cfAccountId || initialAccounts[0]?.id || ""}
                  onChange={(e) => setCfAccountId(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  {initialAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.account_label}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={cfType}
                    onChange={(e) => setCfType(e.target.value as CashflowType)}
                    className="rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-2 text-xs text-white"
                  >
                    <option value="deposit">Deposit Modal</option>
                    <option value="withdrawal">Withdraw (WD)</option>
                    <option value="bonus_claim">Klaim Rebate Cair</option>
                  </select>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={cfAmount}
                    onChange={(e) => setCfAmount(e.target.value)}
                    placeholder="Nominal USDT"
                    className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white font-mono"
                  />
                </div>

                <input
                  type="text"
                  value={cfNotes}
                  onChange={(e) => setCfNotes(e.target.value)}
                  placeholder="Catatan (misal: WD cuan WEEX ke Bybit)"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
                />

                <button
                  type="submit"
                  disabled={cfLoading || initialAccounts.length === 0}
                  className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {cfLoading ? "Menyimpan..." : "Catat Mutasi"}
                </button>
              </form>

              <div className="space-y-2 max-h-64 overflow-y-auto pt-2 border-t border-slate-800">
                {initialCashflows.map((cf) => {
                  const acc = accountMap.get(cf.account_id);
                  return (
                    <div
                      key={cf.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-slate-800/50"
                    >
                      <div>
                        <span className="font-semibold text-slate-200 capitalize">
                          {cf.flow_type.replace("_", " ")}
                        </span>{" "}
                        <span className="text-slate-400">
                          • {acc?.account_label}
                        </span>
                        {cf.notes ? (
                          <div className="text-[11px] text-slate-500">
                            {cf.notes}
                          </div>
                        ) : null}
                      </div>
                      <span
                        className={`font-mono font-bold ${
                          cf.flow_type === "withdrawal"
                            ? "text-amber-300"
                            : "text-emerald-400"
                        }`}
                      >
                        {cf.flow_type === "withdrawal" ? "-" : "+"}$
                        {Number(cf.amount).toFixed(2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}

        {/* TAB 4: CEX ACCOUNTS & API SYNC */}
        {activeTab === "cex" ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white">
                  Manajemen Sumber CEX &amp; Auto-Sync Read-Only API
                </h2>
                <p className="text-xs text-slate-400">
                  Mendukung Bybit, Binance, Gate.io, WEEX, Bitget, MEXC, OKX,
                  BingX via API Read-Only, plus semua CEX lain via CSV / Quick
                  Input
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 text-xs font-semibold text-emerald-300 cursor-pointer"
                >
                  Multi-Paste / SS AI
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAccount(null);
                    setAccountModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  + Tambah CEX
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Daftar Pair Prioritas saat Sync API (khusus CEX seperti Binance
                yang memerlukan filter pair):
              </label>
              <input
                type="text"
                value={syncSymbolsHint}
                onChange={(e) => setSyncSymbolsHint(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-200"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {initialAccounts.map((acc) => {
                const isSyncing = syncingAccountId === acc.id;
                return (
                  <div
                    key={acc.id}
                    className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full"
                          style={{ backgroundColor: acc.color }}
                        />
                        <div>
                          <div className="text-sm font-bold text-white">
                            {acc.account_label}
                          </div>
                          <div className="text-xs text-slate-400">
                            {acc.exchange_name} • Default:{" "}
                            {
                              MARGIN_SOURCE_META[acc.default_margin_source]
                                ?.shortLabel
                            }
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccount(acc);
                            setAccountModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                          title="Edit / Atur API Key"
                        >
                          <Settings2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAccount(acc.id)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800 cursor-pointer"
                          title="Hapus Akun"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-xs rounded-xl bg-slate-950/70 border border-slate-800/80 px-3 py-2">
                      <div>
                        {acc.api_key_hint ? (
                          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-mono">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            API: {acc.api_key_hint}
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            Mode Manual / CSV (API belum diisi)
                          </span>
                        )}
                        {acc.last_synced_at ? (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            Sync terakhir:{" "}
                            {new Date(acc.last_synced_at).toLocaleString(
                              "id-ID"
                            )}
                          </div>
                        ) : null}
                      </div>

                      {acc.api_key_hint ? (
                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => handleSyncApi(acc)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              isSyncing ? "animate-spin" : ""
                            }`}
                          />
                          <span>{isSyncing ? "Syncing..." : "Sync 30H"}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAccount(acc);
                            setAccountModalOpen(true);
                          }}
                          className="text-xs text-emerald-400 hover:underline cursor-pointer"
                        >
                          Hubungkan API
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </main>

      {/* Sticky Bottom App Bar for Mobile (PWA ergonomics) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-800 bg-[#090e17]/95 backdrop-blur-xl px-2 py-1.5">
        <div className="grid grid-cols-5 items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`flex flex-col items-center py-1 text-[10px] font-medium ${
              activeTab === "overview" ? "text-emerald-400" : "text-slate-400"
            }`}
          >
            <LayoutDashboard className="w-4 h-4 mb-0.5" />
            <span>Overview</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("trades")}
            className={`flex flex-col items-center py-1 text-[10px] font-medium ${
              activeTab === "trades" ? "text-emerald-400" : "text-slate-400"
            }`}
          >
            <BookOpen className="w-4 h-4 mb-0.5" />
            <span>Jurnal</span>
          </button>

          <div className="flex justify-center">
            <button
              type="button"
              disabled={initialAccounts.length === 0}
              onClick={() => setTradeModalOpen(true)}
              className="h-11 w-11 -mt-4 rounded-2xl bg-emerald-500 disabled:opacity-40 text-slate-950 shadow-lg shadow-emerald-500/25 flex items-center justify-center"
            >
              <Plus className="w-6 h-6" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab("vouchers")}
            className={`flex flex-col items-center py-1 text-[10px] font-medium ${
              activeTab === "vouchers" ? "text-amber-400" : "text-slate-400"
            }`}
          >
            <Ticket className="w-4 h-4 mb-0.5" />
            <span>Voucher</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("cex")}
            className={`flex flex-col items-center py-1 text-[10px] font-medium ${
              activeTab === "cex" ? "text-emerald-400" : "text-slate-400"
            }`}
          >
            <Layers className="w-4 h-4 mb-0.5" />
            <span>CEX Sync</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      {accountModalOpen ? (
        <AccountModal
          open={accountModalOpen}
          editAccount={editingAccount}
          onClose={() => {
            setAccountModalOpen(false);
            setEditingAccount(null);
          }}
          onSaved={refreshData}
        />
      ) : null}

      {tradeModalOpen ? (
        <TradeModal
          open={tradeModalOpen}
          accounts={initialAccounts}
          vouchers={initialVouchers}
          defaultAccountId={
            selectedAccountId !== "all" ? selectedAccountId : undefined
          }
          onClose={() => setTradeModalOpen(false)}
          onSaved={refreshData}
        />
      ) : null}

      {csvModalOpen ? (
        <CsvImportModal
          open={csvModalOpen}
          accounts={initialAccounts}
          existingTrades={initialTrades}
          defaultAccountId={
            selectedAccountId !== "all" ? selectedAccountId : undefined
          }
          onClose={() => setCsvModalOpen(false)}
          onImported={(summaryMsg) => {
            if (summaryMsg) {
              setBannerMsg({ type: "ok", text: summaryMsg });
            }
            refreshData();
          }}
        />
      ) : null}

      {voucherModalOpen ? (
        <VoucherModal
          open={voucherModalOpen}
          accounts={initialAccounts}
          defaultAccountId={selectedAccountId}
          onClose={() => setVoucherModalOpen(false)}
          onSaved={refreshData}
        />
      ) : null}
    </div>
  );
}
