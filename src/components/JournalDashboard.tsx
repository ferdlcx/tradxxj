"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import {
  computeDashboardAnalytics,
  computeDisciplineCounters,
} from "@/lib/pnl";
import { MARGIN_SOURCE_META } from "@/lib/exchanges";
import type {
  Cashflow,
  CashflowType,
  CexAccount,
  MarginSource,
  Trade,
  TradingPlan,
  Voucher,
} from "@/lib/types";
import { EquityChart } from "./EquityChart";
import { AccountModal } from "./AccountModal";
import { TradeModal } from "./TradeModal";
import { CsvImportModal } from "./CsvImportModal";
import { VoucherModal } from "./VoucherModal";
import {
  DailyRrReminderBanner,
  DailyRrReminderModal,
  RiskTargetFullView,
  TargetGuardrailStrip,
} from "./RiskTargetWorkspace";
import {
  LayoutDashboard,
  BookOpen,
  Ticket,
  Layers,
  Target,
  Download,
  Plus,
  RefreshCw,
  FileSpreadsheet,
  Trash2,
  LogOut,
  AlertTriangle,
  BellRing,
  Settings2,
  Loader2,
  Menu,
  X,
  ArrowUpDown,
  ChevronDown,
} from "lucide-react";

const RR_ACK_STORAGE_KEY = "tradxxj_rr_ack_v1";
const rrStoreListeners = new Set<() => void>();
function subscribeRrStore(cb: () => void) {
  rrStoreListeners.add(cb);
  return () => {
    rrStoreListeners.delete(cb);
  };
}
function notifyRrStore() {
  rrStoreListeners.forEach((cb) => cb());
}

interface JournalDashboardProps {
  userEmail: string;
  initialAccounts: CexAccount[];
  initialVouchers: Voucher[];
  initialTrades: Trade[];
  initialCashflows: Cashflow[];
  initialPlan: TradingPlan | null;
}

type ActiveTab = "overview" | "target" | "trades" | "vouchers" | "cex";
type SortField = "date" | "real_pnl" | "raw_pnl";
type SortDir = "asc" | "desc";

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
  initialPlan,
}: JournalDashboardProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedAccountId, setSelectedAccountId] = useState<string>("all");
  const [marginFilter, setMarginFilter] = useState<"all" | "real" | "voucher">(
    "all"
  );
  const [periodFilter, setPeriodFilter] = useState<
    "all" | "today" | "week" | "month"
  >("all");
  const [searchSymbol, setSearchSymbol] = useState("");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // Mobile off-canvas native <dialog> drawer
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = mobileDrawerRef.current;
    if (!el) return;
    if (mobileNavOpen && !el.open) {
      el.showModal();
    } else if (!mobileNavOpen && el.open) {
      el.close();
    }
  }, [mobileNavOpen]);

  // Modals
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<CexAccount | null>(null);
  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);

  // Sync & quick actions
  const [syncingAccountId, setSyncingAccountId] = useState<string | null>(null);
  const [syncSymbolsHint, setSyncSymbolsHint] = useState(
    "BTC/USDT:USDT, ETH/USDT:USDT, SOL/USDT:USDT"
  );
  const [bannerMsg, setBannerMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [seedingPresets, setSeedingPresets] = useState(false);

  // Cashflow ledger form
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

  const disciplineCounters = useMemo(
    () =>
      computeDisciplineCounters({
        trades: initialTrades,
        totalRealEquity: analytics.totalRealEquity,
        plan: initialPlan,
        filterAccountId: selectedAccountId,
      }),
    [initialTrades, analytics.totalRealEquity, initialPlan, selectedAccountId]
  );

  // Automatic Daily RR Reminder popup + Browser/PWA Notification state
  const [manualRrModalOpen, setManualRrModalOpen] = useState(false);
  const lastOsNotifKeyRef = useRef<string>("");

  const isHydrated = useSyncExternalStore(
    subscribeRrStore,
    () => true,
    () => false
  );

  const notifPermission = useSyncExternalStore<
    NotificationPermission | "unsupported"
  >(
    subscribeRrStore,
    () =>
      typeof window !== "undefined" && "Notification" in window
        ? Notification.permission
        : "unsupported",
    () => "unsupported"
  );

  const activeRrAckKey = disciplineCounters.dailyRrReminder.ackKey;
  const isRrReminderAcked = useSyncExternalStore(
    subscribeRrStore,
    () => {
      if (!activeRrAckKey) return true;
      try {
        const raw = window.localStorage.getItem(RR_ACK_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
        return Boolean(parsed[activeRrAckKey]);
      } catch {
        return false;
      }
    },
    () => true
  );

  const rrModalOpen =
    manualRrModalOpen ||
    (isHydrated &&
      disciplineCounters.dailyRrReminder.shouldAutoPopup &&
      !isRrReminderAcked);

  useEffect(() => {
    const rem = disciplineCounters.dailyRrReminder;
    if (
      !isHydrated ||
      !rem.shouldAutoPopup ||
      isRrReminderAcked ||
      notifPermission !== "granted" ||
      !rem.ackKey ||
      lastOsNotifKeyRef.current === rem.ackKey
    ) {
      return;
    }
    lastOsNotifKeyRef.current = rem.ackKey;
    try {
      new window.Notification(rem.title, {
        body: `${rem.message} ${rem.actionHint}`,
        icon: "/icon.svg",
        tag: rem.ackKey,
      });
    } catch {
      // Ignore environments where ServiceWorker registration is required for Notification constructor
    }
  }, [disciplineCounters.dailyRrReminder, isHydrated, isRrReminderAcked, notifPermission]);

  function handleAcknowledgeRrReminder() {
    if (activeRrAckKey && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(RR_ACK_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
        parsed[activeRrAckKey] = true;
        window.localStorage.setItem(RR_ACK_STORAGE_KEY, JSON.stringify(parsed));
      } catch {
        // Ignore storage quota errors
      }
    }
    setManualRrModalOpen(false);
    notifyRrStore();
  }

  async function handleRequestNotifPermission() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      await window.Notification.requestPermission();
      notifyRrStore();
    } catch {
      // Ignore
    }
  }

  // Total voucher capacity vs remaining for progress bar
  const voucherProgress = useMemo(() => {
    let totalCap = 0;
    let totalRem = 0;
    for (const v of initialVouchers) {
      if (v.status !== "active") continue;
      if (selectedAccountId !== "all" && v.account_id !== selectedAccountId) {
        continue;
      }
      const amt = Number(v.amount) || 0;
      const used = Number(v.used_amount) || 0;
      totalCap += amt;
      totalRem += Math.max(0, amt - used);
    }
    const pct = totalCap > 0 ? Math.round((totalRem / totalCap) * 100) : 0;
    return { totalCap, totalRem, pct };
  }, [initialVouchers, selectedAccountId]);

  const sortedFilteredTrades = useMemo(() => {
    const filtered = initialTrades.filter((t) => {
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

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "date") {
        cmp =
          new Date(a.closed_at || a.opened_at).getTime() -
          new Date(b.closed_at || b.opened_at).getTime();
      } else if (sortField === "real_pnl") {
        cmp = (Number(a.real_net_pnl) || 0) - (Number(b.real_net_pnl) || 0);
      } else if (sortField === "raw_pnl") {
        cmp = (Number(a.raw_net_pnl) || 0) - (Number(b.raw_net_pnl) || 0);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [initialTrades, selectedAccountId, marginFilter, searchSymbol, sortField, sortDir]);

  const journalTrades = useMemo(() => {
    if (periodFilter === "all") return sortedFilteredTrades;
    const now = new Date();
    let cutoff = 0;
    if (periodFilter === "today") {
      cutoff = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        0,
        0,
        0,
        0
      ).getTime();
    } else if (periodFilter === "week") {
      const dayOfWeek = now.getDay();
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      cutoff = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - diffToMonday,
        0,
        0,
        0,
        0
      ).getTime();
    } else if (periodFilter === "month") {
      cutoff = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
    }
    return sortedFilteredTrades.filter(
      (t) => new Date(t.closed_at || t.opened_at).getTime() >= cutoff
    );
  }, [sortedFilteredTrades, periodFilter]);

  const journalFilteredRealPnl = useMemo(
    () =>
      journalTrades.reduce(
        (acc, t) => acc + (t.status === "closed" ? Number(t.real_net_pnl) || 0 : 0),
        0
      ),
    [journalTrades]
  );

  // Ambient sparkline path for hero KPI card (dashboards.md §7d)
  const sparklinePath = useMemo(() => {
    const pts = analytics.equityCurve;
    if (pts.length < 2) return null;
    const w = 140;
    const h = 36;
    const vals = pts.map((p) => p.realCumulative);
    const min = Math.min(...vals, 0);
    const max = Math.max(...vals, 0);
    const span = max - min || 1;
    return pts
      .map((p, i) => {
        const x = (i / (pts.length - 1)) * w;
        const y = h - 4 - ((p.realCumulative - min) / span) * (h - 8);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [analytics.equityCurve]);

  // Ranked CEX accounts by trade activity / absolute Real PnL (dashboards.md §7c)
  const rankedAccounts = useMemo(() => {
    const sorted = [...analytics.byAccount].sort(
      (a, b) => b.realNetPnl - a.realNetPnl
    );
    const maxAbs = Math.max(
      1,
      ...sorted.map((item) => Math.abs(item.realNetPnl))
    );
    return sorted.map((item) => ({
      ...item,
      barPct: Math.max(6, Math.round((Math.abs(item.realNetPnl) / maxAbs) * 100)),
    }));
  }, [analytics.byAccount]);

  function handleToggleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  }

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
        text: "5 sumber CEX (Bybit, Binance, Gate.io, WEEX, Bitget) berhasil diinisialisasi.",
      });
      refreshData();
    } catch {
      setBannerMsg({
        type: "err",
        text: "Gagal menginisialisasi akun CEX starter.",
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
        throw new Error(json.error || "Sinkronisasi gagal");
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
    if (res.ok) refreshData();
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
        "Hapus akun CEX ini beserta seluruh catatan trade & voucher terkait?"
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

  function handleExportCsv() {
    if (journalTrades.length === 0) return;
    const headers = [
      "closed_at",
      "exchange",
      "account_label",
      "symbol",
      "side",
      "leverage",
      "margin_source",
      "gross_pnl",
      "fee_total",
      "raw_skill_pnl",
      "voucher_shield",
      "real_cash_pnl",
      "setup_tag",
      "notes",
    ];
    const escapeCell = (val: unknown) => {
      const s = String(val ?? "");
      if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const csvLines = [
      headers.join(","),
      ...journalTrades.map((t) => {
        const acc = accountMap.get(t.account_id);
        return [
          t.closed_at || t.opened_at,
          acc?.exchange_name || "",
          acc?.account_label || "",
          t.symbol,
          t.side,
          t.leverage,
          t.margin_source,
          t.gross_pnl,
          t.fee_total,
          t.raw_net_pnl,
          t.voucher_absorbed_loss,
          t.real_net_pnl,
          t.setup_tag || "",
          t.notes || "",
        ]
          .map(escapeCell)
          .join(",");
      }),
    ];
    const blob = new Blob([csvLines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tradxxj-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const activeAccountObj =
    selectedAccountId !== "all" ? accountMap.get(selectedAccountId) : null;

  const TAB_LABELS: Record<ActiveTab, string> = {
    overview: "Ringkasan Ekuitas",
    target: "Target & Batas Rugi ($)",
    trades: "Buku Besar Transaksi",
    vouchers: "Inventori Voucher & Kas",
    cex: "Sumber CEX & API",
  };

  function renderSidebarContents(closeDrawerOnSelect: boolean) {
    const navItems: {
      id: ActiveTab;
      label: string;
      count?: number;
      icon: typeof LayoutDashboard;
    }[] = [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "target", label: "Target & Risiko ($)", icon: Target },
      {
        id: "trades",
        label: "Jurnal Trade",
        count: initialTrades.length,
        icon: BookOpen,
      },
      {
        id: "vouchers",
        label: "Voucher & Kas",
        count: initialVouchers.filter((v) => v.status === "active").length,
        icon: Ticket,
      },
      {
        id: "cex",
        label: "Sumber CEX",
        count: initialAccounts.length,
        icon: Layers,
      },
    ];

    return (
      <>
        {/* Brand header inside sidebar */}
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0F766E] font-display text-xs font-bold text-white"
              aria-hidden="true"
            >
              TX
            </span>
            <div>
              <span className="font-display text-sm font-semibold tracking-tight text-slate-900">
                TradxxJ
              </span>
              <span className="ml-1.5 rounded-sm bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                Ledger
              </span>
            </div>
          </div>

          {closeDrawerOnSelect ? (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Tutup menu navigasi"
              className="cursor-pointer rounded-md p-1.5 text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        {/* Navigation + Collapsible CEX Filter Group */}
        <div className="flex-1 overflow-y-auto p-3 space-y-6">
          <ul role="list" className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => {
                      setActiveTab(item.id);
                      if (closeDrawerOnSelect) setMobileNavOpen(false);
                    }}
                    className={`cursor-pointer flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      active
                        ? "bg-slate-200/75 font-medium text-slate-900"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon
                      aria-hidden="true"
                      className={`h-4 w-4 shrink-0 ${
                        active ? "text-[#0F766E]" : "text-slate-500"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                    {item.count !== undefined ? (
                      <span className="ml-auto text-xs tabular-nums text-slate-600">
                        {item.count}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Collapsible CEX Accounts Filter (dashboards.md §2c) */}
          <details open className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm">
              <span>Filter Akun CEX</span>
              <ChevronDown
                aria-hidden="true"
                className="h-3.5 w-3.5 text-slate-500 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none"
              />
            </summary>

            <ul role="list" className="mt-1.5 space-y-0.5">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAccountId("all");
                    if (closeDrawerOnSelect) setMobileNavOpen(false);
                  }}
                  className={`cursor-pointer flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[13px] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                    selectedAccountId === "all"
                      ? "bg-slate-200/75 font-medium text-slate-900"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span>Semua Sumber</span>
                  <span className="text-xs tabular-nums text-slate-600">
                    {initialAccounts.length}
                  </span>
                </button>
              </li>

              {initialAccounts.map((acc) => {
                const isSelected = selectedAccountId === acc.id;
                return (
                  <li key={acc.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        if (closeDrawerOnSelect) setMobileNavOpen(false);
                      }}
                      className={`cursor-pointer flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                        isSelected
                          ? "bg-slate-200/75 font-medium text-slate-900"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: acc.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{acc.account_label}</span>
                    </button>
                  </li>
                );
              })}

              <li className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (closeDrawerOnSelect) setMobileNavOpen(false);
                    setEditingAccount(null);
                    setAccountModalOpen(true);
                  }}
                  className="cursor-pointer flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  <span>Tambah Akun CEX</span>
                </button>
              </li>
            </ul>
          </details>
        </div>

        {/* Sidebar Footer (dashboards.md §2d) */}
        <div className="border-t border-slate-200 p-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-slate-900">
              Private Vault
            </p>
            <p className="truncate text-[11px] text-slate-600">
              Workspace Owner
            </p>
          </div>
          <form action="/auth/signout" method="post">
            <button
              type="submit"
              aria-label="Kunci dan keluar dari sesi"
              title="Kunci Vault"
              className="cursor-pointer rounded-md p-2 text-slate-600 hover:bg-slate-200/70 hover:text-red-700 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <LogOut aria-hidden="true" className="h-4 w-4" />
            </button>
          </form>
        </div>
      </>
    );
  }

  function renderTradesTable(rows: Trade[], compactLimit?: number) {
    const slice = compactLimit ? rows.slice(0, compactLimit) : rows;

    if (slice.length === 0) {
      return (
        <div className="flex flex-col items-center py-14 text-center px-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100">
            <Plus aria-hidden="true" className="h-5 w-5 text-[#0F766E]" />
          </div>
          <h3 className="mt-3 text-sm font-medium text-slate-900">
            Belum ada transaksi pada filter ini
          </h3>
          <p className="mt-1 max-w-[32ch] text-xs text-slate-600">
            Tempel hasil ekstraksi screenshot AI lewat Multi-Paste atau catat
            transaksi manual.
          </p>
          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="mt-4 cursor-pointer rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            Buka Multi-Paste / AI
          </button>
        </div>
      );
    }

    return (
      <div
        className="overflow-x-auto"
        role="region"
        aria-label="Tabel buku besar transaksi"
        tabIndex={0}
      >
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th
                scope="col"
                aria-sort={
                  sortField === "date"
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : undefined
                }
                className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
              >
                <button
                  type="button"
                  onClick={() => handleToggleSort("date")}
                  className="cursor-pointer inline-flex items-center gap-1 uppercase hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
                >
                  <span>Tanggal</span>
                  <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                </button>
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
              >
                Sumber CEX
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
              >
                Kontrak
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
              >
                Skema Margin
              </th>
              <th
                scope="col"
                aria-sort={
                  sortField === "raw_pnl"
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : undefined
                }
                className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-slate-600"
              >
                <button
                  type="button"
                  onClick={() => handleToggleSort("raw_pnl")}
                  className="cursor-pointer inline-flex items-center justify-end gap-1 uppercase hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
                >
                  <span>Pure Skill</span>
                  <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                </button>
              </th>
              <th
                scope="col"
                className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-slate-600"
              >
                Shield Voucher
              </th>
              <th
                scope="col"
                aria-sort={
                  sortField === "real_pnl"
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : undefined
                }
                className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-slate-600"
              >
                <button
                  type="button"
                  onClick={() => handleToggleSort("real_pnl")}
                  className="cursor-pointer inline-flex items-center justify-end gap-1 uppercase hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
                >
                  <span>Real Cash PnL</span>
                  <ArrowUpDown aria-hidden="true" className="h-3 w-3" />
                </button>
              </th>
              <th scope="col" className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-slate-600">
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 bg-white">
            {slice.map((tr) => {
              const acc = accountMap.get(tr.account_id);
              const meta =
                MARGIN_SOURCE_META[tr.margin_source] ?? MARGIN_SOURCE_META.real;
              const realPnl = Number(tr.real_net_pnl) || 0;
              const rawPnl = Number(tr.raw_net_pnl) || 0;
              const saved = Number(tr.voucher_absorbed_loss) || 0;

              return (
                <tr
                  key={tr.id}
                  className="hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none"
                >
                  <td className="px-4 py-3 whitespace-nowrap text-xs tabular-nums text-slate-600">
                    {new Date(tr.closed_at || tr.opened_at).toLocaleString(
                      "id-ID",
                      {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      }
                    )}
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap text-xs font-medium text-slate-800">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="h-2 w-2 rounded-full shrink-0"
                        style={{ backgroundColor: acc?.color || "#0F766E" }}
                        aria-hidden="true"
                      />
                      <span>{acc?.account_label || "CEX"}</span>
                    </span>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900">
                        {tr.symbol}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-sm px-1.5 py-0.5 text-[11px] font-medium tabular-nums ring-1 ring-inset ${
                          tr.side === "long"
                            ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                            : "bg-red-50 text-red-700 ring-red-600/20"
                        }`}
                      >
                        {tr.side === "long" ? "LONG ↑" : "SHORT ↓"}{" "}
                        {Number(tr.leverage)}x
                      </span>
                    </div>
                    {tr.notes || tr.setup_tag ? (
                      <p className="mt-0.5 max-w-xs truncate text-[11px] text-slate-500">
                        {[tr.setup_tag, tr.notes].filter(Boolean).join(" • ")}
                      </p>
                    ) : null}
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleCycleTradeMargin(tr)}
                      title="Klik untuk mengganti tipe margin & hitung ulang Real PnL"
                      className={`cursor-pointer inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-medium ${meta.badgeClass} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]`}
                    >
                      {meta.shortLabel} ↻
                    </button>
                  </td>

                  <td
                    className={`px-4 py-3 whitespace-nowrap text-right text-xs font-medium tabular-nums ${
                      rawPnl > 0
                        ? "text-emerald-700"
                        : rawPnl < 0
                          ? "text-red-700"
                          : "text-slate-600"
                    }`}
                  >
                    {fmtUsd(rawPnl)}
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap text-right text-xs font-medium tabular-nums text-[#B45309]">
                    {saved > 0 ? `+${fmtUsd(saved, false)}` : "—"}
                  </td>

                  <td
                    className={`px-4 py-3 whitespace-nowrap text-right text-xs font-semibold tabular-nums ${
                      realPnl > 0
                        ? "text-emerald-700"
                        : realPnl < 0
                          ? "text-red-700"
                          : "text-slate-900"
                    }`}
                  >
                    {fmtUsd(realPnl)}
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    <button
                      type="button"
                      onClick={() => handleDeleteTrade(tr.id)}
                      aria-label={`Hapus transaksi ${tr.symbol}`}
                      className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                    >
                      <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="grid h-dvh grid-cols-[15.5rem_1fr] grid-rows-[3.5rem_1fr] max-md:grid-cols-1 bg-[#F8FAFC] text-slate-900">
      {/* Desktop Fixed Sidebar (dashboards.md §1 & §2) */}
      <aside
        aria-label="Sidebar buku besar"
        className="row-span-full flex flex-col border-r border-slate-200 bg-slate-50 max-md:hidden"
      >
        <nav aria-label="Navigasi utama" className="flex flex-1 flex-col min-h-0">
          {renderSidebarContents(false)}
        </nav>
      </aside>

      {/* Mobile Off-Canvas Native <dialog> Drawer (dashboards.md §2e) */}
      <dialog
        id="mobile-nav-drawer"
        ref={mobileDrawerRef}
        onClose={() => setMobileNavOpen(false)}
        onClick={(e) => {
          if (e.target === mobileDrawerRef.current) {
            setMobileNavOpen(false);
          }
        }}
        aria-label="Menu navigasi mobile"
        className="m-0 h-dvh max-h-dvh w-68 max-w-[82vw] border-r border-slate-200 bg-slate-50 p-0 text-slate-900 shadow-xl md:hidden"
      >
        <div className="flex h-full flex-col">{renderSidebarContents(true)}</div>
      </dialog>

      {/* Topbar Header — 56px solid white, single border-b, zero glassmorphism (dashboards.md §3) */}
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 md:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Buka menu navigasi"
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-nav-drawer"
            className="cursor-pointer -ml-1.5 rounded-md p-2 text-slate-600 hover:bg-slate-100 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <Menu aria-hidden="true" className="h-5 w-5" />
          </button>

          {/* Breadcrumb path */}
          <ol className="flex items-center gap-1.5 text-sm min-w-0">
            <li className="hidden sm:inline text-slate-600">TradxxJ</li>
            <li className="hidden sm:inline text-slate-300" aria-hidden="true">
              /
            </li>
            <li className="font-display font-semibold text-slate-900 truncate">
              {TAB_LABELS[activeTab]}
            </li>
            {activeAccountObj ? (
              <>
                <li className="text-slate-300" aria-hidden="true">
                  /
                </li>
                <li className="inline-flex items-center gap-1.5 truncate text-xs font-medium text-slate-600">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: activeAccountObj.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {activeAccountObj.account_label}
                  </span>
                </li>
              </>
            ) : null}
          </ol>

          {isPending ? (
            <span role="status" aria-label="Memperbarui data">
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin text-[#0F766E] motion-reduce:animate-none"
              />
            </span>
          ) : null}
        </div>

        {/* Action Cluster */}
        <div className="flex items-center gap-2 shrink-0">
          {disciplineCounters.dailyRrReminder.shouldAutoPopup ? (
            <button
              type="button"
              onClick={() => setManualRrModalOpen(true)}
              className={`cursor-pointer hidden sm:inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                disciplineCounters.isDailyLockedOut
                  ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              <BellRing aria-hidden="true" className="h-3.5 w-3.5" />
              <span>
                {disciplineCounters.isDailyLockedOut
                  ? `Stop Rugi ${fmtUsd(disciplineCounters.todayRealPnl)}`
                  : `Target ${fmtUsd(disciplineCounters.todayRealPnl)} ✓`}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setCsvModalOpen(true)}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            <FileSpreadsheet
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[#0F766E]"
            />
            <span>Multi-Paste / AI</span>
          </button>

          <button
            type="button"
            disabled={initialAccounts.length === 0}
            onClick={() => setTradeModalOpen(true)}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-40 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            <span>Catat Trade</span>
          </button>
        </div>
      </header>

      {/* Main Independent Scroll Surface */}
      <main className="overflow-y-auto p-4 md:p-6 lg:p-8">
        <div className="mx-auto max-w-[1400px] space-y-6">
          {/* Status / Error Banner */}
          {bannerMsg ? (
            <div
              role="status"
              className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium ${
                bannerMsg.type === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              <span>{bannerMsg.text}</span>
              <button
                type="button"
                onClick={() => setBannerMsg(null)}
                aria-label="Tutup pesan status"
                className="cursor-pointer rounded-sm p-1 text-current hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {/* Automatic Daily RR Reminder Banner (Both +Target RR & -Stop Loss RR & >1R) */}
          <DailyRrReminderBanner
            counters={disciplineCounters}
            notifPermission={notifPermission}
            onRequestNotifPermission={handleRequestNotifPermission}
            onOpenDetail={
              disciplineCounters.dailyRrReminder.shouldAutoPopup
                ? () => setManualRrModalOpen(true)
                : undefined
            }
          />

          {/* Expiring Voucher Semantic Alert */}
          {analytics.expiringSoonVouchers.length > 0 ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-[#B45309]"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <div>
                <span className="font-semibold">
                  Voucher Mendekati Kedaluwarsa:{" "}
                </span>
                {analytics.expiringSoonVouchers.map((v, i) => {
                  const acc = accountMap.get(v.account_id);
                  const rem = Math.max(
                    0,
                    Number(v.amount) - Number(v.used_amount)
                  );
                  return (
                    <span key={v.id} className="tabular-nums">
                      {i > 0 ? " • " : ""}
                      {acc?.exchange_name} {v.title} (Sisa ${rem.toFixed(2)},
                      exp {v.expires_at?.slice(0, 10)})
                    </span>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Clean First-Run Empty Ledger State when 0 CEX accounts exist */}
          {initialAccounts.length === 0 ? (
            <section className="rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
                  Inisialisasi Buku Besar
                </p>
                <h1 className="mt-1 font-display text-lg font-semibold text-slate-900">
                  Mulai dari 5 sumber CEX utama atau langsung tempel Multi-Paste
                </h1>
                <p className="mt-1.5 text-sm text-slate-600">
                  Kamu bisa membuat 5 akun CEX sekaligus (Bybit, Binance,
                  Gate.io, WEEX Bonus, Bitget), atau langsung menekan{" "}
                  <strong>Multi-Paste / AI</strong> untuk membuat akun CEX
                  secara otomatis dari baris transaksi.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={seedingPresets}
                    onClick={handleQuickStarter5Cex}
                    className="cursor-pointer inline-flex items-center gap-2 rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                  >
                    {seedingPresets ? (
                      <Loader2
                        aria-hidden="true"
                        className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                      />
                    ) : null}
                    <span>
                      Inisialisasi 5 CEX (Bybit, Binance, Gate.io, WEEX, Bitget)
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCsvModalOpen(true)}
                    className="cursor-pointer rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                  >
                    Langsung Multi-Paste / SS AI
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingAccount(null);
                      setAccountModalOpen(true);
                    }}
                    className="cursor-pointer rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                  >
                    Tambah CEX Manual
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {/* VIEW 1: OVERVIEW (Canonical Sequence: Asymmetric KPIs → 2fr/1fr Chart+Ranking → Table) */}
          {activeTab === "overview" ? (
            <div className="space-y-6">
              {/* Row 1: Asymmetric KPI Row — Lead Hero Metric spans 2 cols + embedded sparkline (dashboards.md §6) */}
              <section
                aria-label="Metrik utama buku besar"
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
              >
                {/* Dominant Lead Card (sm:col-span-2) */}
                <article className="sm:col-span-2 rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-medium text-slate-600">
                        Real Cashflow Net PnL (Uang Asli)
                      </p>
                      <p
                        className={`mt-1 font-display text-3xl font-semibold tabular-nums ${
                          analytics.totalRealNetPnl > 0
                            ? "text-emerald-700"
                            : analytics.totalRealNetPnl < 0
                              ? "text-red-700"
                              : "text-slate-900"
                        }`}
                      >
                        {fmtUsd(analytics.totalRealNetPnl)}
                      </p>
                    </div>

                    {sparklinePath ? (
                      <svg
                        viewBox="0 0 140 36"
                        className="h-10 w-32 shrink-0 overflow-visible"
                        aria-hidden="true"
                      >
                        <path
                          d={sparklinePath}
                          fill="none"
                          stroke={
                            analytics.totalRealNetPnl >= 0
                              ? "#0F766E"
                              : "#B91C1C"
                          }
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : null}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 text-xs">
                    <span className="inline-flex items-center rounded-sm bg-emerald-50 px-2 py-0.5 font-medium tabular-nums text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                      Cuan Cair Voucher:{" "}
                      {fmtUsd(analytics.realProfitFromVouchers)}
                    </span>
                    <span className="text-slate-600 tabular-nums">
                      Total Ekuitas Asli:{" "}
                      <strong className="font-semibold text-slate-900">
                        {fmtUsd(analytics.totalRealEquity, false)}
                      </strong>
                    </span>
                    <span className="ml-auto text-slate-600 tabular-nums">
                      Real Max DD: {fmtUsd(-analytics.realMaxDrawdown)}
                    </span>
                  </div>
                </article>

                {/* Card 2: Pure Trading Skill PnL */}
                <article className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-600">
                      Pure Skill PnL (Raw)
                    </p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-slate-900">
                      {fmtUsd(analytics.totalRawNetPnl)}
                    </p>
                  </div>

                  <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-600">
                    <div className="flex items-center justify-between">
                      <span>Winrate Murni</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {analytics.skillWinRate}% ({analytics.closedTrades}{" "}
                        trade)
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Profit Factor</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {analytics.skillProfitFactor} • Raw DD{" "}
                        {fmtUsd(-analytics.skillMaxDrawdown)}
                      </span>
                    </div>
                  </div>
                </article>

                {/* Card 3: Voucher Shield & Remaining Quota Progress */}
                <article className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-600">
                      Loss Ditanggung Voucher
                    </p>
                    <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#B45309]">
                      +{fmtUsd(analytics.totalLossSavedByVouchers, false)}
                    </p>
                  </div>

                  <div className="mt-3 border-t border-slate-100 pt-3">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span>Sisa Kuota Aktif</span>
                      <span className="font-semibold tabular-nums text-slate-900">
                        {fmtUsd(analytics.activeVoucherRemaining, false)}
                      </span>
                    </div>
                    <div
                      className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100"
                      role="progressbar"
                      aria-valuenow={voucherProgress.pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Sisa kuota voucher aktif ${voucherProgress.pct}%`}
                    >
                      <div
                        className="h-full rounded-full bg-[#0F766E] transition-transform duration-200 ease-out motion-reduce:transition-none"
                        style={{
                          width: "100%",
                          transform: `scaleX(${voucherProgress.pct / 100})`,
                          transformOrigin: "left",
                        }}
                      />
                    </div>
                  </div>
                </article>
              </section>

              {/* Row 1.5: Weekly/Monthly Target & Daily -2R Guardrail Counter Strip */}
              <TargetGuardrailStrip
                counters={disciplineCounters}
                onOpenRiskTab={() => setActiveTab("target")}
              />

              {/* Row 2: Hero Chart (2fr) + CEX Contribution Ranking Panel (1fr) (dashboards.md §5 & §7) */}
              <section
                aria-label="Analisis tren dan kontribusi exchange"
                className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_1fr]"
              >
                {/* Hero Trend Chart */}
                <article className="rounded-lg border border-slate-200 bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-slate-900">
                        Kurva Ekuitas: Real Cashflow vs Pure Skill
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Selisih vertikal menunjukkan efektivitas proteksi bonus
                        voucher terhadap modal asli
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={initialAccounts.length === 0}
                      onClick={() => setVoucherModalOpen(true)}
                      className="cursor-pointer rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      + Catat Voucher
                    </button>
                  </div>
                  <div className="px-5 py-4">
                    <EquityChart
                      points={analytics.equityCurve}
                      onEmptyAction={() => setCsvModalOpen(true)}
                    />
                  </div>
                </article>

                {/* Side Panel: CEX Ranking BarList (dashboards.md §7c — breaks card monotony!) */}
                <article className="rounded-lg border border-slate-200 bg-white flex flex-col">
                  <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-slate-900">
                        Kontribusi per Sumber CEX
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-600">
                        Diurutkan berdasarkan Real Cash PnL
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("cex")}
                      className="cursor-pointer text-xs font-medium text-[#0F766E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
                    >
                      Kelola API
                    </button>
                  </div>

                  <div className="flex-1 px-5 py-4">
                    {rankedAccounts.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-600">
                        Belum ada sumber CEX terdaftar.
                      </p>
                    ) : (
                      <ul role="list" className="space-y-3.5">
                        {rankedAccounts.map((item) => {
                          const accObj = accountMap.get(item.accountId);
                          return (
                            <li key={item.accountId} className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-2 font-medium text-slate-800 truncate">
                                  <span
                                    className="h-2 w-2 rounded-full shrink-0"
                                    style={{ backgroundColor: item.color }}
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    {item.accountLabel}
                                  </span>
                                  <span className="text-slate-500 tabular-nums">
                                    ({item.tradeCount})
                                  </span>
                                </span>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`font-semibold tabular-nums ${
                                      item.realNetPnl > 0
                                        ? "text-emerald-700"
                                        : item.realNetPnl < 0
                                          ? "text-red-700"
                                          : "text-slate-700"
                                    }`}
                                  >
                                    {fmtUsd(item.realNetPnl)}
                                  </span>
                                  {item.hasApi && accObj ? (
                                    <button
                                      type="button"
                                      disabled={
                                        syncingAccountId === item.accountId
                                      }
                                      onClick={() => handleSyncApi(accObj)}
                                      aria-label={`Sinkronisasi API ${item.accountLabel}`}
                                      className="cursor-pointer rounded-sm p-1 text-slate-500 hover:bg-slate-100 hover:text-[#0F766E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                                    >
                                      <RefreshCw
                                        aria-hidden="true"
                                        className={`h-3 w-3 ${
                                          syncingAccountId === item.accountId
                                            ? "animate-spin motion-reduce:animate-none"
                                            : ""
                                        }`}
                                      />
                                    </button>
                                  ) : null}
                                </div>
                              </div>

                              <div className="relative h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`absolute inset-y-0 left-0 rounded-full ${
                                    item.realNetPnl >= 0
                                      ? "bg-[#0F766E]"
                                      : "bg-red-600"
                                  }`}
                                  style={{ width: `${item.barPct}%` }}
                                />
                              </div>

                              {item.voucherSaved > 0 ? (
                                <p className="text-[11px] tabular-nums text-slate-600">
                                  Raw: {fmtUsd(item.rawNetPnl)} • Shield Voucher
                                  +{fmtUsd(item.voucherSaved, false)}
                                </p>
                              ) : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </article>
              </section>

              {/* Row 3: Full-width Recent Ledger Table Drill-down */}
              <section
                aria-label="Transaksi terbaru"
                className="rounded-lg border border-slate-200 bg-white overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Transaksi Terakhir
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Klik tag skema margin pada baris mana pun untuk menghitung
                      ulang dampak uang asli secara instan
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("trades")}
                    className="cursor-pointer text-xs font-medium text-[#0F766E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
                  >
                    Buka Semua ({sortedFilteredTrades.length}) →
                  </button>
                </div>

                {renderTradesTable(sortedFilteredTrades, 8)}
              </section>
            </div>
          ) : null}

          {/* VIEW 1B: TARGET & 1R SIZING CALCULATOR WORKSPACE */}
          {activeTab === "target" ? (
            <RiskTargetFullView
              key={JSON.stringify(initialPlan)}
              counters={disciplineCounters}
              initialPlan={initialPlan}
              onPlanSaved={(msg) => {
                setBannerMsg({ type: "ok", text: msg });
                refreshData();
              }}
            />
          ) : null}

          {/* VIEW 2: FULL LEDGER TABLE + TARGET PROGRESS & STATUS UI */}
          {activeTab === "trades" ? (
            <div className="space-y-6">
              {/* Target Progress & Status UI directly inside Jurnal Trade */}
              <TargetGuardrailStrip
                counters={disciplineCounters}
                onOpenRiskTab={() => setActiveTab("target")}
              />

              <section
                aria-label="Buku besar transaksi lengkap"
                className="rounded-lg border border-slate-200 bg-white overflow-hidden"
              >
                {/* Filter Toolbar (dashboards.md §8) */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Period filter matching Harian / Mingguan / Bulanan targets */}
                    <div
                      role="tablist"
                      aria-label="Filter periode jurnal"
                      className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
                    >
                      {(
                        [
                          { id: "all", label: "Semua" },
                          { id: "today", label: "Hari Ini" },
                          { id: "week", label: "Minggu Ini" },
                          { id: "month", label: "Bulan Ini" },
                        ] as const
                      ).map((p) => {
                        const selected = periodFilter === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            onClick={() => setPeriodFilter(p.id)}
                            className={`cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                              selected
                                ? "bg-white text-slate-900 shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>

                    <div
                      role="tablist"
                      aria-label="Filter tipe margin"
                      className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5"
                    >
                      {(
                        [
                          { id: "all", label: "Semua Margin" },
                          { id: "real", label: "Uang Asli" },
                          { id: "voucher", label: "Voucher / Bonus" },
                        ] as const
                      ).map((f) => {
                        const selected = marginFilter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            onClick={() => setMarginFilter(f.id)}
                            className={`cursor-pointer rounded-sm px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                              selected
                                ? "bg-white text-slate-900 shadow-xs"
                                : "text-slate-600 hover:text-slate-900"
                            }`}
                          >
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <span
                      className={`rounded-sm px-2 py-1 text-xs font-semibold tabular-nums ring-1 ring-inset ${
                        journalFilteredRealPnl > 0
                          ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                          : journalFilteredRealPnl < 0
                            ? "bg-red-50 text-red-700 ring-red-600/20"
                            : "bg-slate-100 text-slate-700 ring-slate-500/20"
                      }`}
                    >
                      {journalTrades.length} trade:{" "}
                      {fmtUsd(journalFilteredRealPnl)}
                    </span>

                    <label htmlFor="filter-symbol-search" className="sr-only">
                      Cari simbol kontrak
                    </label>
                    <input
                      id="filter-symbol-search"
                      type="search"
                      value={searchSymbol}
                      onChange={(e) => setSearchSymbol(e.target.value)}
                      placeholder="Cari kontrak (BTC, SOL...)"
                      className="flex-1 sm:w-48 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    />
                    <button
                      type="button"
                      disabled={journalTrades.length === 0}
                      onClick={handleExportCsv}
                      className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      <Download aria-hidden="true" className="h-3.5 w-3.5" />
                      <span>Export CSV</span>
                    </button>
                  </div>
                </div>

                {renderTradesTable(journalTrades)}
              </section>
            </div>
          ) : null}

          {/* VIEW 3: VOUCHER INVENTORY & REAL CASHFLOW LEDGER */}
          {activeTab === "vouchers" ? (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.8fr_1.2fr]">
              {/* Left: Voucher Inventory Table/List */}
              <section
                aria-label="Inventori voucher aktif"
                className="rounded-lg border border-slate-200 bg-white overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-slate-900">
                      Inventori Bonus &amp; Trial Fund Voucher
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Kuota aktif dan batas waktu klaim di seluruh exchange
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={initialAccounts.length === 0}
                    onClick={() => setVoucherModalOpen(true)}
                    className="cursor-pointer rounded-md bg-[#0F766E] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-40 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                  >
                    + Tambah Voucher
                  </button>
                </div>

                {initialVouchers.length === 0 ? (
                  <div className="py-12 text-center px-4">
                    <p className="text-sm font-medium text-slate-900">
                      Belum ada kuota voucher tercatat
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Tambahkan Trial Fund atau Loss Deduction voucher untuk
                      memantau sisa saldo bonus.
                    </p>
                  </div>
                ) : (
                  <ul role="list" className="divide-y divide-slate-100">
                    {initialVouchers.map((v) => {
                      const acc = accountMap.get(v.account_id);
                      const total = Number(v.amount) || 0;
                      const used = Number(v.used_amount) || 0;
                      const rem = Math.max(0, total - used);
                      const remPct =
                        total > 0
                          ? Math.min(100, Math.round((rem / total) * 100))
                          : 0;

                      return (
                        <li key={v.id} className="px-5 py-4 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-slate-900">
                                  {v.title}
                                </span>
                                <span className="rounded-sm bg-amber-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-[#B45309] ring-1 ring-inset ring-amber-600/20">
                                  {v.voucher_type} • Cover {v.coverage_pct}%
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-slate-600">
                                {acc?.exchange_name} ({acc?.account_label})
                                {v.expires_at
                                  ? ` • Kedaluwarsa: ${v.expires_at.slice(0, 10)}`
                                  : ""}
                              </p>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="text-right tabular-nums">
                                <p className="text-sm font-semibold text-slate-900">
                                  ${rem.toFixed(2)}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  dari ${total.toFixed(2)}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteVoucher(v.id)}
                                aria-label={`Hapus voucher ${v.title}`}
                                className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                              >
                                <Trash2
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                />
                              </button>
                            </div>
                          </div>

                          <div
                            className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
                            role="progressbar"
                            aria-valuenow={remPct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`Sisa voucher ${v.title}: ${remPct}%`}
                          >
                            <div
                              className="h-full rounded-full bg-[#0F766E]"
                              style={{ width: `${remPct}%` }}
                            />
                          </div>

                          {v.notes ? (
                            <p className="text-xs text-slate-600">
                              Syarat: {v.notes}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              {/* Right: Real Wallet Cashflow Mutation */}
              <section
                aria-label="Mutasi kas uang asli"
                className="rounded-lg border border-slate-200 bg-white p-5 space-y-4"
              >
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Mutasi Dompet Uang Asli
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Catat Deposit, Penarikan (WD), atau Klaim Rebate Cair
                  </p>
                </div>

                <form onSubmit={handleAddCashflow} className="space-y-3">
                  <div>
                    <label
                      htmlFor="cf-account"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Akun CEX
                    </label>
                    <select
                      id="cf-account"
                      value={cfAccountId || initialAccounts[0]?.id || ""}
                      onChange={(e) => setCfAccountId(e.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    >
                      {initialAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.account_label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="cf-type"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Jenis Mutasi
                      </label>
                      <select
                        id="cf-type"
                        value={cfType}
                        onChange={(e) =>
                          setCfType(e.target.value as CashflowType)
                        }
                        className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                      >
                        <option value="deposit">Deposit Modal</option>
                        <option value="withdrawal">Withdraw (WD)</option>
                        <option value="bonus_claim">Klaim Rebate Cair</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="cf-amount"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Nominal (USDT)
                      </label>
                      <input
                        id="cf-amount"
                        type="number"
                        step="any"
                        min="0.01"
                        required
                        value={cfAmount}
                        onChange={(e) => setCfAmount(e.target.value)}
                        placeholder="100.00"
                        className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs tabular-nums text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="cf-notes"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Keterangan
                    </label>
                    <input
                      id="cf-notes"
                      type="text"
                      value={cfNotes}
                      onChange={(e) => setCfNotes(e.target.value)}
                      placeholder="Misal: WD profit bonus WEEX ke wallet utama"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={cfLoading || initialAccounts.length === 0}
                    className="cursor-pointer w-full rounded-md bg-[#0F766E] py-2 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-40 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                  >
                    {cfLoading ? "Menyimpan..." : "Simpan Mutasi Kas"}
                  </button>
                </form>

                {initialCashflows.length > 0 ? (
                  <ul
                    role="list"
                    className="max-h-60 divide-y divide-slate-100 overflow-y-auto border-t border-slate-200 pt-2"
                  >
                    {initialCashflows.map((cf) => {
                      const acc = accountMap.get(cf.account_id);
                      const isOut = cf.flow_type === "withdrawal";
                      return (
                        <li
                          key={cf.id}
                          className="flex items-center justify-between py-2 text-xs"
                        >
                          <div>
                            <span className="font-medium capitalize text-slate-900">
                              {cf.flow_type.replace("_", " ")}
                            </span>{" "}
                            <span className="text-slate-500">
                              • {acc?.account_label}
                            </span>
                            {cf.notes ? (
                              <p className="text-[11px] text-slate-500">
                                {cf.notes}
                              </p>
                            ) : null}
                          </div>
                          <span
                            className={`font-semibold tabular-nums ${
                              isOut ? "text-[#B45309]" : "text-emerald-700"
                            }`}
                          >
                            {isOut ? "-" : "+"}${Number(cf.amount).toFixed(2)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </section>
            </div>
          ) : null}

          {/* VIEW 4: CEX ACCOUNTS & READ-ONLY API SYNC TABLE */}
          {activeTab === "cex" ? (
            <div className="space-y-4">
              <section className="rounded-lg border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-sm font-semibold text-slate-900">
                    Daftar Sumber CEX &amp; Koneksi Read-Only API
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    Mendukung sinkronisasi CCXT (Bybit, Binance, Gate.io,
                    Bitget, MEXC, OKX, BingX) dan konektor khusus WEEX Contract
                    V2
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAccount(null);
                    setAccountModalOpen(true);
                  }}
                  className="cursor-pointer rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                >
                  + Tambah Sumber CEX
                </button>
              </section>

              <div className="rounded-lg border border-slate-200 bg-white p-4">
                <label
                  htmlFor="cex-sync-pairs"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Daftar Kontrak Prioritas saat Sync API (digunakan oleh CEX
                  seperti Binance USD-M yang mewajibkan parameter pair):
                </label>
                <input
                  id="cex-sync-pairs"
                  type="text"
                  value={syncSymbolsHint}
                  onChange={(e) => setSyncSymbolsHint(e.target.value)}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>

              <div
                className="overflow-x-auto rounded-lg border border-slate-200 bg-white"
                role="region"
                aria-label="Tabel sumber akun CEX"
                tabIndex={0}
              >
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th
                        scope="col"
                        className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
                      >
                        Label Akun
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
                      >
                        Exchange
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
                      >
                        Default Margin
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-slate-600"
                      >
                        Status API Read-Only
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-3 text-right text-xs font-medium uppercase tracking-wide text-slate-600"
                      >
                        Aksi
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {initialAccounts.map((acc) => {
                      const isSyncing = syncingAccountId === acc.id;
                      const meta =
                        MARGIN_SOURCE_META[acc.default_margin_source] ??
                        MARGIN_SOURCE_META.real;

                      return (
                        <tr
                          key={acc.id}
                          className="hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none"
                        >
                          <td className="px-4 py-3 whitespace-nowrap font-medium text-slate-900">
                            <span className="inline-flex items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: acc.color }}
                                aria-hidden="true"
                              />
                              <span>{acc.account_label}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                            {acc.exchange_name}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center rounded-sm px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs">
                            {acc.api_key_hint ? (
                              <div>
                                <span className="font-mono font-medium text-emerald-700">
                                  Terhubung ({acc.api_key_hint})
                                </span>
                                {acc.last_synced_at ? (
                                  <p className="text-[11px] tabular-nums text-slate-500">
                                    Sync:{" "}
                                    {new Date(
                                      acc.last_synced_at
                                    ).toLocaleString("id-ID")}
                                  </p>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-slate-500">
                                Mode Multi-Paste / Manual
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {acc.api_key_hint ? (
                                <button
                                  type="button"
                                  disabled={isSyncing}
                                  onClick={() => handleSyncApi(acc)}
                                  className="cursor-pointer inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                                >
                                  <RefreshCw
                                    aria-hidden="true"
                                    className={`h-3 w-3 ${
                                      isSyncing
                                        ? "animate-spin motion-reduce:animate-none"
                                        : ""
                                    }`}
                                  />
                                  <span>
                                    {isSyncing ? "Syncing..." : "Sync 30H"}
                                  </span>
                                </button>
                              ) : null}

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingAccount(acc);
                                  setAccountModalOpen(true);
                                }}
                                aria-label={`Pengaturan akun ${acc.account_label}`}
                                className="cursor-pointer rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                              >
                                <Settings2
                                  aria-hidden="true"
                                  className="h-4 w-4"
                                />
                              </button>

                              <button
                                type="button"
                                onClick={() => handleDeleteAccount(acc.id)}
                                aria-label={`Hapus akun ${acc.account_label}`}
                                className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                              >
                                <Trash2
                                  aria-hidden="true"
                                  className="h-4 w-4"
                                />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <footer className="border-t border-slate-200 pt-4 pb-6 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>TradxxJ Multi-CEX Ledger</span>
            <span className="tabular-nums">
              {initialAccounts.length} sumber CEX • {initialTrades.length}{" "}
              catatan transaksi
            </span>
          </footer>
        </div>
      </main>

      {/* Native <dialog> Modals */}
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
          counters={disciplineCounters}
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
          counters={disciplineCounters}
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

      {rrModalOpen ? (
        <DailyRrReminderModal
          open={rrModalOpen}
          counters={disciplineCounters}
          notifPermission={notifPermission}
          onRequestNotifPermission={handleRequestNotifPermission}
          onAcknowledge={handleAcknowledgeRrReminder}
          onOpenTargetSettings={() => setActiveTab("target")}
        />
      ) : null}
    </div>
  );
}
