"use client";

import { useEffect, useMemo, useState } from "react";
import {
  computeWeightedSpotCost,
  evaluateAssetValuation,
  formatIdr,
  pickAssetColor,
  POPULAR_CRYPTO_COINS,
  searchCoinGeckoCoins,
  SUPPORTED_FIAT_CURRENCIES,
} from "@/lib/coingecko";
import type {
  AssetKind,
  Cashflow,
  CexAccount,
  CoinGeckoMarketPayload,
  CoinGeckoSearchCoin,
  FiatCurrencyCode,
  PortfolioAsset,
} from "@/lib/types";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  Landmark,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";

function fmtUsd(val: number, withPlus = false): string {
  const sign = val > 0 ? (withPlus ? "+" : "") : val < 0 ? "-" : "";
  const abs = Math.abs(val);
  const maxFrac = abs > 0 && abs < 1 ? 4 : 2;
  return `${sign}$${abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: maxFrac,
  })}`;
}

function parseDecimalInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1";

const INFLOW_CATEGORIES = [
  "Top Up / Deposit",
  "WD Profit Trading",
  "Gaji / Pemasukan",
  "Bonus / Airdrop",
  "Lainnya",
];

const OUTFLOW_CATEGORIES = [
  "Tarik ke Bank",
  "Beli Aset / Crypto",
  "Kebutuhan / Biaya",
  "Transfer Keluar",
  "Lainnya",
];

interface WalletAssetsTabProps {
  accounts: CexAccount[];
  cashflows: Cashflow[];
  assets: PortfolioAsset[];
  cexRealEquityUsd: number;
  market: CoinGeckoMarketPayload;
  marketLoading: boolean;
  onRefreshMarket: (extraCoinIds?: string[]) => void;
  onAssetsChanged: (nextAssets: PortfolioAsset[]) => Promise<void>;
  onCashflowChanged: () => void;
  onBannerMsg: (type: "ok" | "err", text: string) => void;
}

export function WalletAssetsTab({
  accounts,
  cashflows,
  assets,
  cexRealEquityUsd,
  market,
  marketLoading,
  onRefreshMarket,
  onAssetsChanged,
  onCashflowChanged,
  onBannerMsg,
}: WalletAssetsTabProps) {
  const [displayCurrency, setDisplayCurrency] = useState<"USD" | "IDR">("IDR");
  const [subView, setSubView] = useState<"both" | "cashflow" | "assets">(
    "both"
  );

  // ---------------- Cash-In / Cash-Out Easy Calculator State ----------------
  const [flowDirection, setFlowDirection] = useState<"in" | "out">("in");
  const [flowInputCurrency, setFlowInputCurrency] = useState<"IDR" | "USD">(
    "IDR"
  );
  const [flowAmountInput, setFlowAmountInput] = useState("");
  const [flowCategory, setFlowCategory] = useState(INFLOW_CATEGORIES[0]);
  const [flowNotes, setFlowNotes] = useState("");
  const [flowTargetScope, setFlowTargetScope] = useState<string>("personal");
  const [flowSaving, setFlowSaving] = useState(false);
  const [deletingFlowId, setDeletingFlowId] = useState<string | null>(null);
  const [flowPeriod, setFlowPeriod] = useState<
    "all" | "today" | "week" | "month"
  >("month");
  const [flowFilterDir, setFlowFilterDir] = useState<"all" | "in" | "out">(
    "all"
  );

  // ---------------- Live Fiat & Crypto Asset Form State ----------------
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [assetKind, setAssetKind] = useState<AssetKind>("crypto");
  const [selectedCoinId, setSelectedCoinId] = useState("bitcoin");
  const [selectedSymbol, setSelectedSymbol] = useState("BTC");
  const [selectedName, setSelectedName] = useState("Bitcoin");
  const [selectedFiat, setSelectedFiat] = useState<FiatCurrencyCode>("IDR");
  const [assetQtyInput, setAssetQtyInput] = useState("");
  const [assetLocation, setAssetLocation] = useState("");
  const [assetAvgBuyInput, setAssetAvgBuyInput] = useState("");
  const [spotSaveMode, setSpotSaveMode] = useState<"overwrite" | "dca">(
    "overwrite"
  );
  const [assetSaving, setAssetSaving] = useState(false);

  // Live CoinGecko search
  const [coinSearchQuery, setCoinSearchQuery] = useState("");
  const [coinSearchResults, setCoinSearchResults] = useState<
    CoinGeckoSearchCoin[]
  >([]);
  const [coinSearching, setCoinSearching] = useState(false);

  useEffect(() => {
    const q = coinSearchQuery.trim();
    if (q.length < 2) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCoinSearching(true);
      const found = await searchCoinGeckoCoins(q);
      if (!cancelled) {
        setCoinSearchResults(found);
        setCoinSearching(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [coinSearchQuery]);

  const usdToIdr = market.usdToIdr || 16250;

  function fmtPrimary(usdVal: number, withPlus = false): string {
    if (displayCurrency === "IDR") {
      return formatIdr(usdVal * usdToIdr, withPlus);
    }
    return fmtUsd(usdVal, withPlus);
  }

  function fmtSecondary(usdVal: number, withPlus = false): string {
    if (displayCurrency === "IDR") {
      return fmtUsd(usdVal, withPlus);
    }
    return formatIdr(usdVal * usdToIdr, withPlus);
  }

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );

  // ---------------- Evaluated Portfolio Holdings ----------------
  const evaluatedAssets = useMemo(() => {
    const rows = assets.map((asset) => {
      const val = evaluateAssetValuation(asset, market);
      return {
        asset,
        ...val,
      };
    });
    rows.sort((a, b) => b.valueUsd - a.valueUsd);
    const totalUsd = rows.reduce((sum, r) => sum + r.valueUsd, 0);
    const cryptoUsd = rows
      .filter((r) => r.asset.kind === "crypto")
      .reduce((sum, r) => sum + r.valueUsd, 0);
    const fiatUsd = rows
      .filter((r) => r.asset.kind === "fiat")
      .reduce((sum, r) => sum + r.valueUsd, 0);

    return {
      rows: rows.map((r) => ({
        ...r,
        sharePct: totalUsd > 0 ? (r.valueUsd / totalUsd) * 100 : 0,
      })),
      totalUsd,
      cryptoUsd,
      fiatUsd,
    };
  }, [assets, market]);

  // ---------------- Evaluated Cash-In / Cash-Out Ledger ----------------
  const cashflowLedger = useMemo(() => {
    const now = new Date();
    let cutoff = 0;
    if (flowPeriod === "today") {
      cutoff = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        0,
        0,
        0,
        0
      ).getTime();
    } else if (flowPeriod === "week") {
      const day = now.getDay();
      const diff = day === 0 ? 6 : day - 1;
      cutoff = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() - diff,
        0,
        0,
        0,
        0
      ).getTime();
    } else if (flowPeriod === "month") {
      cutoff = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0).getTime();
    }

    let totalInUsd = 0;
    let totalOutUsd = 0;
    let inCount = 0;
    let outCount = 0;

    const periodMatched = cashflows.filter((cf) => {
      const ts = new Date(cf.occurred_at || cf.created_at).getTime();
      return ts >= cutoff;
    });

    for (const cf of periodMatched) {
      const amt = Number(cf.amount) || 0;
      const isOut = cf.flow_type === "withdrawal";
      if (isOut) {
        totalOutUsd += amt;
        outCount++;
      } else {
        totalInUsd += amt;
        inCount++;
      }
    }

    const visibleRows = periodMatched.filter((cf) => {
      const isOut = cf.flow_type === "withdrawal";
      if (flowFilterDir === "in" && isOut) return false;
      if (flowFilterDir === "out" && !isOut) return false;
      return true;
    });

    const netUsd = totalInUsd - totalOutUsd;
    const sumAbs = totalInUsd + totalOutUsd;
    const inRatioPct = sumAbs > 0 ? Math.round((totalInUsd / sumAbs) * 100) : 50;

    return {
      visibleRows,
      totalInUsd,
      totalOutUsd,
      netUsd,
      inCount,
      outCount,
      inRatioPct,
    };
  }, [cashflows, flowPeriod, flowFilterDir]);

  // Live preview of cash-in/out input
  const parsedFlowRaw = Math.max(0, Number(flowAmountInput) || 0);
  const previewFlowUsd =
    flowInputCurrency === "IDR" ? parsedFlowRaw / usdToIdr : parsedFlowRaw;
  const previewFlowIdr =
    flowInputCurrency === "IDR" ? parsedFlowRaw : parsedFlowRaw * usdToIdr;

  function handleAddQuickChip(increment: number) {
    const cur = Number(flowAmountInput) || 0;
    setFlowAmountInput(String(Math.round((cur + increment) * 100) / 100));
  }

  async function handleSubmitFlow(e: React.FormEvent) {
    e.preventDefault();
    if (previewFlowUsd <= 0) return;
    setFlowSaving(true);
    try {
      const isPersonal = flowTargetScope === "personal";
      const targetAccountId = isPersonal ? "auto" : flowTargetScope;
      const flowType = flowDirection === "in" ? "deposit" : "withdrawal";

      const noteSegments: string[] = [`[${flowCategory}]`];
      if (flowInputCurrency === "IDR") {
        noteSegments.push(`(${formatIdr(parsedFlowRaw)})`);
      }
      if (flowNotes.trim()) {
        noteSegments.push(flowNotes.trim());
      }

      const res = await fetch("/api/cashflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: targetAccountId,
          flowType,
          amount: Math.round(previewFlowUsd * 10000) / 10000,
          isRealMoney: !isPersonal,
          notes: noteSegments.join(" "),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal mencatat arus kas");
      }

      setFlowAmountInput("");
      setFlowNotes("");
      onCashflowChanged();
      onBannerMsg(
        "ok",
        `${flowDirection === "in" ? "Uang Masuk" : "Uang Keluar"} ${
          flowInputCurrency === "IDR"
            ? formatIdr(parsedFlowRaw)
            : fmtUsd(previewFlowUsd)
        } berhasil dicatat.`
      );
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal menyimpan arus kas"
      );
    } finally {
      setFlowSaving(false);
    }
  }

  async function handleDeleteFlow(id: string) {
    setDeletingFlowId(id);
    try {
      const res = await fetch(`/api/cashflows?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        onCashflowChanged();
      }
    } finally {
      setDeletingFlowId(null);
    }
  }

  const parsedAssetQty = Math.max(0, parseDecimalInput(assetQtyInput));
  const parsedAssetAvgBuy = Math.max(0, parseDecimalInput(assetAvgBuyInput));

  const matchedExistingSpotAsset = useMemo(() => {
    if (assetKind !== "crypto") return null;
    if (editingAssetId) {
      return assets.find((a) => a.id === editingAssetId) ?? null;
    }
    const targetLoc = (assetLocation.trim() || "Spot Wallet").toLowerCase();
    return (
      assets.find(
        (a) =>
          a.kind === "crypto" &&
          a.coinId.toLowerCase() === selectedCoinId.toLowerCase() &&
          a.location.toLowerCase() === targetLoc
      ) ?? null
    );
  }, [assetKind, editingAssetId, assets, assetLocation, selectedCoinId]);

  const effectiveSpotPreview = useMemo(() => {
    if (
      assetKind === "crypto" &&
      spotSaveMode === "dca" &&
      matchedExistingSpotAsset &&
      parsedAssetQty > 0
    ) {
      return computeWeightedSpotCost(
        matchedExistingSpotAsset.quantity,
        matchedExistingSpotAsset.avgBuyUsd ?? 0,
        parsedAssetQty,
        parsedAssetAvgBuy
      );
    }
    return {
      totalQty: parsedAssetQty,
      newCostPrice: parsedAssetAvgBuy,
    };
  }, [
    assetKind,
    spotSaveMode,
    matchedExistingSpotAsset,
    parsedAssetQty,
    parsedAssetAvgBuy,
  ]);

  // Live preview of asset being added/edited
  const previewAssetValuation = useMemo(() => {
    const qty =
      assetKind === "crypto" ? effectiveSpotPreview.totalQty : parsedAssetQty;
    const avgCost =
      assetKind === "crypto" && effectiveSpotPreview.newCostPrice > 0
        ? effectiveSpotPreview.newCostPrice
        : null;
    const tempAsset: PortfolioAsset =
      assetKind === "fiat"
        ? {
            id: "preview",
            kind: "fiat",
            coinId: selectedFiat.toLowerCase(),
            symbol: selectedFiat,
            name:
              SUPPORTED_FIAT_CURRENCIES.find((f) => f.code === selectedFiat)
                ?.name ?? selectedFiat,
            quantity: qty,
            location: assetLocation || "Bank / Dompet",
            avgBuyUsd: null,
            color: pickAssetColor(selectedFiat),
            updatedAt: "",
          }
        : {
            id: "preview",
            kind: "crypto",
            coinId: selectedCoinId,
            symbol: selectedSymbol,
            name: selectedName,
            quantity: qty,
            location: assetLocation || "Spot Wallet",
            avgBuyUsd: avgCost,
            color: pickAssetColor(selectedSymbol),
            updatedAt: "",
          };
    return evaluateAssetValuation(tempAsset, market);
  }, [
    assetKind,
    effectiveSpotPreview,
    parsedAssetQty,
    selectedFiat,
    selectedCoinId,
    selectedSymbol,
    selectedName,
    assetLocation,
    market,
  ]);

  function handleSelectCryptoPreset(coin: {
    coinId: string;
    symbol: string;
    name: string;
  }) {
    setAssetKind("crypto");
    setSelectedCoinId(coin.coinId);
    setSelectedSymbol(coin.symbol);
    setSelectedName(coin.name);
    setCoinSearchQuery("");
    setCoinSearchResults([]);
    if (!market.quotes[coin.coinId.toLowerCase()]) {
      onRefreshMarket([coin.coinId]);
    }
  }

  function handleStartEditAsset(item: PortfolioAsset) {
    setEditingAssetId(item.id);
    setAssetKind(item.kind);
    setSpotSaveMode("overwrite");
    if (item.kind === "fiat") {
      setSelectedFiat((item.symbol.toUpperCase() as FiatCurrencyCode) || "IDR");
    } else {
      setSelectedCoinId(item.coinId);
      setSelectedSymbol(item.symbol);
      setSelectedName(item.name);
    }
    setAssetQtyInput(String(item.quantity));
    setAssetLocation(item.location);
    setAssetAvgBuyInput(item.avgBuyUsd ? String(item.avgBuyUsd) : "");
  }

  function handleCancelEditAsset() {
    setEditingAssetId(null);
    setSpotSaveMode("overwrite");
    setAssetQtyInput("");
    setAssetLocation("");
    setAssetAvgBuyInput("");
  }

  async function handleSaveAsset(e: React.FormEvent) {
    e.preventDefault();
    const qty = parseDecimalInput(assetQtyInput);
    if (!Number.isFinite(qty) || qty <= 0) return;

    setAssetSaving(true);
    try {
      const isFiat = assetKind === "fiat";
      const symbol = isFiat ? selectedFiat : selectedSymbol.toUpperCase();
      const coinId = isFiat
        ? selectedFiat.toLowerCase()
        : selectedCoinId.toLowerCase();
      const name = isFiat
        ? SUPPORTED_FIAT_CURRENCIES.find((f) => f.code === selectedFiat)?.name ??
          selectedFiat
        : selectedName;
      const location =
        assetLocation.trim() || (isFiat ? "Rekening / E-Wallet" : "Spot Wallet");
      const rawAvgBuy = parseDecimalInput(assetAvgBuyInput);
      const avgBuyUsd = !isFiat && rawAvgBuy > 0 ? rawAvgBuy : null;

      let nextList: PortfolioAsset[];
      if (editingAssetId) {
        nextList = assets.map((a) => {
          if (a.id !== editingAssetId) return a;
          if (!isFiat && spotSaveMode === "dca") {
            const weighted = computeWeightedSpotCost(
              a.quantity,
              a.avgBuyUsd ?? 0,
              qty,
              rawAvgBuy
            );
            return {
              ...a,
              kind: assetKind,
              coinId,
              symbol,
              name,
              quantity: weighted.totalQty,
              location,
              avgBuyUsd:
                weighted.newCostPrice > 0 ? weighted.newCostPrice : a.avgBuyUsd,
              color: pickAssetColor(symbol),
              updatedAt: new Date().toISOString(),
            };
          }
          return {
            ...a,
            kind: assetKind,
            coinId,
            symbol,
            name,
            quantity: qty,
            location,
            avgBuyUsd,
            color: pickAssetColor(symbol),
            updatedAt: new Date().toISOString(),
          };
        });
      } else {
        // Merge if exact same coinId + location exists, otherwise add new
        const existingIdx = assets.findIndex(
          (a) =>
            a.kind === assetKind &&
            a.coinId.toLowerCase() === coinId &&
            a.location.toLowerCase() === location.toLowerCase()
        );
        if (existingIdx >= 0) {
          nextList = assets.map((a, idx) => {
            if (idx !== existingIdx) return a;
            if (!isFiat && spotSaveMode === "dca") {
              const weighted = computeWeightedSpotCost(
                a.quantity,
                a.avgBuyUsd ?? 0,
                qty,
                rawAvgBuy
              );
              return {
                ...a,
                quantity: weighted.totalQty,
                avgBuyUsd:
                  weighted.newCostPrice > 0
                    ? weighted.newCostPrice
                    : a.avgBuyUsd,
                updatedAt: new Date().toISOString(),
              };
            }
            return {
              ...a,
              quantity: qty,
              avgBuyUsd: avgBuyUsd ?? a.avgBuyUsd,
              updatedAt: new Date().toISOString(),
            };
          });
        } else {
          const newItem: PortfolioAsset = {
            id: `${symbol.toLowerCase()}-${Date.now().toString(36)}`,
            kind: assetKind,
            coinId,
            symbol,
            name,
            quantity: qty,
            location,
            avgBuyUsd,
            color: pickAssetColor(symbol),
            updatedAt: new Date().toISOString(),
          };
          nextList = [newItem, ...assets];
        }
      }

      await onAssetsChanged(nextList);
      if (!isFiat && !market.quotes[coinId]) {
        onRefreshMarket([coinId]);
      }
      setEditingAssetId(null);
      setSpotSaveMode("overwrite");
      setAssetQtyInput("");
      setAssetAvgBuyInput("");
      onBannerMsg(
        "ok",
        !isFiat && spotSaveMode === "dca" && matchedExistingSpotAsset
          ? `DCA ${symbol} (${location}) digabung — Cost Price diperbarui otomatis.`
          : `Aset ${symbol} (${location}) berhasil disimpan.`
      );
    } catch (err) {
      onBannerMsg(
        "err",
        err instanceof Error ? err.message : "Gagal menyimpan aset"
      );
    } finally {
      setAssetSaving(false);
    }
  }

  async function handleDeleteAsset(id: string) {
    const filtered = assets.filter((a) => a.id !== id);
    await onAssetsChanged(filtered);
    if (editingAssetId === id) {
      handleCancelEditAsset();
    }
  }

  const combinedNetWorthUsd =
    evaluatedAssets.totalUsd + Math.max(0, cexRealEquityUsd);

  return (
    <div className="space-y-6">
      {/* Hero Wallet Net-Worth & Live CoinGecko FX Card */}
      <section
        aria-label="Ringkasan dompet arus kas dan aset realtime"
        className="wallet-hero-surface rounded-2xl p-5 sm:p-6 text-white"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#CCFBF1]">
                <Wallet aria-hidden="true" className="h-3.5 w-3.5" />
                <span>Dompet Kas &amp; Portofolio Live</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-emerald-200">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-emerald-300"
                  aria-hidden="true"
                />
                <span>
                  CoinGecko Live • $1 ={" "}
                  {formatIdr(usdToIdr)}
                </span>
              </span>
            </div>

            <p className="mt-3 text-xs font-medium text-teal-100/85">
              Total Kekayaan Gabungan (Aset Fiat &amp; Crypto + Modal Trading CEX)
            </p>
            <p className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-white">
              {fmtPrimary(combinedNetWorthUsd)}
            </p>
            <p className="mt-0.5 text-xs font-medium tabular-nums text-teal-100/85">
              ≈ {fmtSecondary(combinedNetWorthUsd)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Primary Display Currency Toggle */}
            <div
              role="tablist"
              aria-label="Mata uang utama tampilan"
              className="flex rounded-lg bg-black/20 p-0.5 ring-1 ring-white/15"
            >
              <button
                type="button"
                role="tab"
                aria-selected={displayCurrency === "IDR"}
                onClick={() => setDisplayCurrency("IDR")}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  displayCurrency === "IDR"
                    ? "bg-white text-[#08332E]"
                    : "text-teal-100 hover:text-white"
                }`}
              >
                IDR (Rp)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={displayCurrency === "USD"}
                onClick={() => setDisplayCurrency("USD")}
                className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  displayCurrency === "USD"
                    ? "bg-white text-[#08332E]"
                    : "text-teal-100 hover:text-white"
                }`}
              >
                USD ($)
              </button>
            </div>

            <button
              type="button"
              disabled={marketLoading}
              onClick={() => onRefreshMarket()}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-white/12 px-3 py-1.5 text-xs font-medium text-white ring-1 ring-white/20 hover:bg-white/20 disabled:opacity-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <RefreshCw
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${
                  marketLoading ? "animate-spin motion-reduce:animate-none" : ""
                }`}
              />
              <span>{marketLoading ? "Memuat..." : "Update Harga"}</span>
            </button>
          </div>
        </div>

        {/* Sub-breakdown inside Hero */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-white/15 pt-4 sm:grid-cols-3">
          <div className="rounded-xl bg-white/8 px-3.5 py-2.5">
            <p className="text-[11px] text-teal-100/80">
              Aset Terkini (Fiat &amp; Crypto)
            </p>
            <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-white">
              {fmtPrimary(evaluatedAssets.totalUsd)}
            </p>
            <p className="text-[11px] tabular-nums text-teal-100/75">
              Crypto {fmtUsd(evaluatedAssets.cryptoUsd)} • Fiat{" "}
              {fmtUsd(evaluatedAssets.fiatUsd)}
            </p>
          </div>

          <div className="rounded-xl bg-white/8 px-3.5 py-2.5">
            <p className="text-[11px] text-teal-100/80">
              Saldo Ekuitas Trading CEX
            </p>
            <p className="mt-0.5 font-display text-lg font-semibold tabular-nums text-white">
              {fmtPrimary(Math.max(0, cexRealEquityUsd))}
            </p>
            <p className="text-[11px] tabular-nums text-teal-100/75">
              ≈ {fmtSecondary(Math.max(0, cexRealEquityUsd))}
            </p>
          </div>

          <div className="rounded-xl bg-white/8 px-3.5 py-2.5">
            <p className="text-[11px] text-teal-100/80">
              Selisih Masuk - Keluar (
              {flowPeriod === "all"
                ? "Semua"
                : flowPeriod === "today"
                  ? "Hari Ini"
                  : flowPeriod === "week"
                    ? "Minggu Ini"
                    : "Bulan Ini"}
              )
            </p>
            <p
              className={`mt-0.5 font-display text-lg font-semibold tabular-nums ${
                cashflowLedger.netUsd >= 0
                  ? "text-emerald-200"
                  : "text-rose-200"
              }`}
            >
              {fmtPrimary(cashflowLedger.netUsd, true)}
            </p>
            <p className="text-[11px] tabular-nums text-teal-100/75">
              {cashflowLedger.inCount} masuk • {cashflowLedger.outCount} keluar
            </p>
          </div>
        </div>
      </section>

      {/* Sub-navigation Toggle for Focused vs Split View */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Mode tampilan kas dan aset"
          className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-2xs"
        >
          {(
            [
              { id: "both", label: "Semua Sekaligus" },
              { id: "cashflow", label: "Hitung Masuk & Keluar" },
              { id: "assets", label: "Aset Fiat & Crypto Live" },
            ] as const
          ).map((tab) => {
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubView(tab.id)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  active
                    ? "bg-[#0F766E] text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span className="text-xs tabular-nums text-slate-500">
          Update harga terakhir:{" "}
          {new Date(market.fetchedAt).toLocaleTimeString("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </span>
      </div>

      {/* Main Split / Focused Workspace */}
      <div
        className={`grid grid-cols-1 gap-6 ${
          subView === "both" ? "xl:grid-cols-2" : ""
        }`}
      >
        {/* ================= SECTION 1: EASY MASUK / KELUAR CALCULATOR ================= */}
        {subView === "both" || subView === "cashflow" ? (
          <section
            aria-label="Perhitungan uang masuk dan keluar"
            className="wallet-card rounded-2xl border border-slate-200 bg-white p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Perhitungan Masuk &amp; Keluar
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Catat pemasukan atau pengeluaran dalam Rupiah maupun Dolar
                  dengan konversi otomatis
                </p>
              </div>

              {/* Period Selector */}
              <div
                role="tablist"
                aria-label="Periode rekap masuk keluar"
                className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              >
                {(
                  [
                    { id: "today", label: "Hari Ini" },
                    { id: "week", label: "Minggu" },
                    { id: "month", label: "Bulan" },
                    { id: "all", label: "Semua" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={flowPeriod === p.id}
                    onClick={() => setFlowPeriod(p.id)}
                    className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium transition-colors duration-150 motion-reduce:transition-none ${
                      flowPeriod === p.id
                        ? "bg-white font-semibold text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Masuk vs Keluar Visual Summary Cards */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg bg-white p-2.5 border border-slate-200/80">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <ArrowDownLeft aria-hidden="true" className="h-3 w-3" />
                    <span>Total Masuk</span>
                  </span>
                  <p className="mt-1 font-display text-sm sm:text-base font-semibold tabular-nums text-emerald-700 truncate">
                    {fmtPrimary(cashflowLedger.totalInUsd, true)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500 truncate">
                    {fmtSecondary(cashflowLedger.totalInUsd)}
                  </p>
                </div>

                <div className="rounded-lg bg-white p-2.5 border border-slate-200/80">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700">
                    <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
                    <span>Total Keluar</span>
                  </span>
                  <p className="mt-1 font-display text-sm sm:text-base font-semibold tabular-nums text-red-700 truncate">
                    -{fmtPrimary(cashflowLedger.totalOutUsd, false)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500 truncate">
                    -{fmtSecondary(cashflowLedger.totalOutUsd)}
                  </p>
                </div>

                <div className="rounded-lg bg-white p-2.5 border border-slate-200/80">
                  <span className="text-[11px] font-medium text-slate-600">
                    Selisih Bersih
                  </span>
                  <p
                    className={`mt-1 font-display text-sm sm:text-base font-semibold tabular-nums truncate ${
                      cashflowLedger.netUsd >= 0
                        ? "text-slate-900"
                        : "text-red-700"
                    }`}
                  >
                    {fmtPrimary(cashflowLedger.netUsd, true)}
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500 truncate">
                    {fmtSecondary(cashflowLedger.netUsd, true)}
                  </p>
                </div>
              </div>

              {/* Masuk vs Keluar Dual Proportion Bar */}
              <div className="space-y-1">
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-red-200">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-200 motion-reduce:transition-none"
                    style={{ width: `${cashflowLedger.inRatioPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] tabular-nums text-slate-500">
                  <span>Masuk {cashflowLedger.inRatioPct}%</span>
                  <span>Keluar {100 - cashflowLedger.inRatioPct}%</span>
                </div>
              </div>
            </div>

            {/* Frictionless Quick Entry Form */}
            <form
              onSubmit={handleSubmitFlow}
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5"
            >
              {/* Big Masuk / Keluar Switch */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={flowDirection === "in"}
                  onClick={() => {
                    setFlowDirection("in");
                    setFlowCategory(INFLOW_CATEGORIES[0]);
                  }}
                  className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                    flowDirection === "in"
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <ArrowDownLeft aria-hidden="true" className="h-4 w-4" />
                  <span>+ Uang Masuk</span>
                </button>

                <button
                  type="button"
                  aria-pressed={flowDirection === "out"}
                  onClick={() => {
                    setFlowDirection("out");
                    setFlowCategory(OUTFLOW_CATEGORIES[0]);
                  }}
                  className={`cursor-pointer flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                    flowDirection === "out"
                      ? "border-red-600 bg-red-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                  <span>- Uang Keluar</span>
                </button>
              </div>

              {/* Amount + Currency Switch */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="quick-flow-amount"
                    className="text-xs font-medium text-slate-700"
                  >
                    Nominal {flowDirection === "in" ? "Masuk" : "Keluar"}
                  </label>
                  <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                    {(["IDR", "USD"] as const).map((cur) => (
                      <button
                        key={cur}
                        type="button"
                        onClick={() => {
                          setFlowInputCurrency(cur);
                          setFlowAmountInput("");
                        }}
                        className={`cursor-pointer rounded-sm px-2 py-0.5 text-[11px] font-semibold ${
                          flowInputCurrency === cur
                            ? "bg-[#0F766E] text-white"
                            : "text-slate-600"
                        }`}
                      >
                        {cur === "IDR" ? "Rupiah (Rp)" : "Dolar ($)"}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400"
                  >
                    {flowInputCurrency === "IDR" ? "Rp" : "$"}
                  </span>
                  <input
                    id="quick-flow-amount"
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={flowAmountInput}
                    onChange={(e) => setFlowAmountInput(e.target.value)}
                    placeholder={
                      flowInputCurrency === "IDR" ? "500000" : "50.00"
                    }
                    className={`${INPUT_CLASS} py-2.5 text-sm font-semibold tabular-nums ${
                      flowInputCurrency === "IDR" ? "pl-9 pr-14" : "pl-7 pr-14"
                    }`}
                  />
                  {flowAmountInput ? (
                    <button
                      type="button"
                      onClick={() => setFlowAmountInput("")}
                      className="cursor-pointer absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-100"
                    >
                      Reset
                    </button>
                  ) : null}
                </div>

                {/* Quick Additive Chips */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {(flowInputCurrency === "IDR"
                    ? [
                        { label: "+50rb", val: 50_000 },
                        { label: "+100rb", val: 100_000 },
                        { label: "+250rb", val: 250_000 },
                        { label: "+500rb", val: 500_000 },
                        { label: "+1jt", val: 1_000_000 },
                        { label: "+5jt", val: 5_000_000 },
                      ]
                    : [
                        { label: "+$5", val: 5 },
                        { label: "+$10", val: 10 },
                        { label: "+$25", val: 25 },
                        { label: "+$50", val: 50 },
                        { label: "+$100", val: 100 },
                        { label: "+$500", val: 500 },
                      ]
                  ).map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleAddQuickChip(chip.val)}
                      className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium tabular-nums text-slate-700 hover:bg-slate-100"
                    >
                      {chip.label}
                    </button>
                  ))}

                  {parsedFlowRaw > 0 ? (
                    <span className="ml-auto text-[11px] font-medium tabular-nums text-[#0F766E]">
                      ≈{" "}
                      {flowInputCurrency === "IDR"
                        ? fmtUsd(previewFlowUsd)
                        : formatIdr(previewFlowIdr)}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* 1-Click Category Chips */}
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kategori
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(flowDirection === "in"
                    ? INFLOW_CATEGORIES
                    : OUTFLOW_CATEGORIES
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={flowCategory === cat}
                      onClick={() => setFlowCategory(cat)}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 motion-reduce:transition-none ${
                        flowCategory === cat
                          ? "border-[#0F766E] bg-[#F0FDFA] font-semibold text-[#0F766E]"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Scope + Notes */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="quick-flow-scope"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Dompet Tujuan / Sumber
                  </label>
                  <select
                    id="quick-flow-scope"
                    value={flowTargetScope}
                    onChange={(e) => setFlowTargetScope(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    <option value="personal">
                      Dompet Pribadi / Umum (Non-Margin CEX)
                    </option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        Modal CEX: {acc.account_label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="quick-flow-note"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Catatan Singkat (Opsional)
                  </label>
                  <input
                    id="quick-flow-note"
                    type="text"
                    value={flowNotes}
                    onChange={(e) => setFlowNotes(e.target.value)}
                    placeholder="Mis. BCA ke Binance / Tarik profit"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={flowSaving || previewFlowUsd <= 0}
                className={`cursor-pointer flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold text-white disabled:opacity-45 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                  flowDirection === "in"
                    ? "bg-[#0F766E] hover:bg-[#115E59] focus-visible:ring-[#0F766E]"
                    : "bg-red-600 hover:bg-red-700 focus-visible:ring-red-600"
                }`}
              >
                {flowSaving ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                  />
                ) : (
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span>
                  Catat {flowDirection === "in" ? "Uang Masuk" : "Uang Keluar"}
                </span>
              </button>
            </form>

            {/* Cashflow History List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Riwayat Masuk &amp; Keluar ({cashflowLedger.visibleRows.length}
                  )
                </h3>
                <div className="flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                  {(
                    [
                      { id: "all", label: "Semua" },
                      { id: "in", label: "Masuk" },
                      { id: "out", label: "Keluar" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFlowFilterDir(f.id)}
                      className={`cursor-pointer rounded-sm px-2 py-0.5 font-medium ${
                        flowFilterDir === f.id
                          ? "bg-white font-semibold text-slate-900 shadow-2xs"
                          : "text-slate-600"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {cashflowLedger.visibleRows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
                  Belum ada catatan masuk/keluar pada filter periode ini.
                </p>
              ) : (
                <ul
                  role="list"
                  className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white"
                >
                  {cashflowLedger.visibleRows.map((cf) => {
                    const isOut = cf.flow_type === "withdrawal";
                    const amtUsd = Number(cf.amount) || 0;
                    const acc = accountMap.get(cf.account_id);
                    return (
                      <li
                        key={cf.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-50/80"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                              isOut
                                ? "bg-red-50 text-red-700"
                                : "bg-emerald-50 text-emerald-700"
                            }`}
                            aria-hidden="true"
                          >
                            {isOut ? (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate">
                              {cf.notes ||
                                (isOut ? "Uang Keluar" : "Uang Masuk")}
                            </p>
                            <p className="text-[11px] text-slate-500 tabular-nums">
                              {new Date(
                                cf.occurred_at || cf.created_at
                              ).toLocaleString("id-ID", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}{" "}
                              •{" "}
                              {cf.is_real_money
                                ? `Modal CEX (${acc?.account_label || "CEX"})`
                                : "Dompet Pribadi"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right tabular-nums">
                            <p
                              className={`font-semibold ${
                                isOut ? "text-red-700" : "text-emerald-700"
                              }`}
                            >
                              {isOut ? "-" : "+"}
                              {fmtPrimary(amtUsd, false)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {fmtSecondary(amtUsd, false)}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={deletingFlowId === cf.id}
                            onClick={() => handleDeleteFlow(cf.id)}
                            aria-label="Hapus catatan kas"
                            className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        ) : null}

        {/* ================= SECTION 2: LIVE FIAT & CRYPTO ASSETS (COINGECKO) ================= */}
        {subView === "both" || subView === "assets" ? (
          <section
            aria-label="Daftar aset terkini fiat dan crypto realtime CoinGecko"
            className="wallet-card rounded-2xl border border-slate-200 bg-white p-5 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Aset Terkini (Fiat &amp; Crypto Realtime)
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Pantau saldo bank/e-wallet &amp; koin crypto dengan harga live
                  otomatis dari CoinGecko
                </p>
              </div>
              <span className="rounded-lg bg-[#F0FDFA] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/20">
                {assets.length} Aset
              </span>
            </div>

            {/* Portfolio Allocation Visual Bar */}
            {evaluatedAssets.rows.length > 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">
                    Komposisi Nilai Aset
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {fmtPrimary(evaluatedAssets.totalUsd)}
                  </span>
                </div>

                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                  {evaluatedAssets.rows.map((r) => (
                    <div
                      key={r.asset.id}
                      style={{
                        width: `${Math.max(1.5, r.sharePct)}%`,
                        backgroundColor: r.asset.color,
                      }}
                      title={`${r.asset.symbol}: ${r.sharePct.toFixed(1)}%`}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums text-slate-600">
                  {evaluatedAssets.rows.slice(0, 6).map((r) => (
                    <span
                      key={r.asset.id}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: r.asset.color }}
                        aria-hidden="true"
                      />
                      <strong className="font-semibold text-slate-800">
                        {r.asset.symbol}
                      </strong>
                      <span>{r.sharePct.toFixed(1)}%</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {/* Add / Edit Asset Form */}
            <form
              onSubmit={handleSaveAsset}
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800">
                  {editingAssetId
                    ? `Update Saldo ${
                        assetKind === "fiat" ? selectedFiat : selectedSymbol
                      }`
                    : "Tambah / Update Aset Baru"}
                </span>

                {editingAssetId ? (
                  <button
                    type="button"
                    onClick={handleCancelEditAsset}
                    className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    <X aria-hidden="true" className="h-3.5 w-3.5" />
                    <span>Batal Edit</span>
                  </button>
                ) : (
                  <div
                    role="tablist"
                    aria-label="Jenis aset"
                    className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={assetKind === "crypto"}
                      onClick={() => setAssetKind("crypto")}
                      className={`cursor-pointer inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                        assetKind === "crypto"
                          ? "bg-[#0F766E] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Coins aria-hidden="true" className="h-3 w-3" />
                      <span>Crypto</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={assetKind === "fiat"}
                      onClick={() => setAssetKind("fiat")}
                      className={`cursor-pointer inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                        assetKind === "fiat"
                          ? "bg-[#0F766E] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Landmark aria-hidden="true" className="h-3 w-3" />
                      <span>Fiat / Bank</span>
                    </button>
                  </div>
                )}
              </div>

              {assetKind === "crypto" ? (
                <div className="space-y-2.5">
                  {/* Popular 1-click Crypto Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {POPULAR_CRYPTO_COINS.slice(0, 12).map((coin) => {
                      const active = selectedCoinId === coin.coinId;
                      return (
                        <button
                          key={coin.coinId}
                          type="button"
                          onClick={() => handleSelectCryptoPreset(coin)}
                          className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors duration-150 motion-reduce:transition-none ${
                            active
                              ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          }`}
                        >
                          {coin.symbol}
                        </button>
                      );
                    })}
                  </div>

                  {/* CoinGecko Live Search for Any Coin */}
                  <div className="relative">
                    <Search
                      aria-hidden="true"
                      className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400"
                    />
                    <input
                      id="coingecko-coin-search"
                      type="search"
                      value={coinSearchQuery}
                      onChange={(e) => {
                        const nextQ = e.target.value;
                        setCoinSearchQuery(nextQ);
                        if (nextQ.trim().length < 2) {
                          setCoinSearchResults([]);
                        }
                      }}
                      placeholder={`Terpilih: ${selectedSymbol} (${selectedName}) — atau ketik cari koin CoinGecko lain...`}
                      className={`${INPUT_CLASS} pl-8`}
                    />
                    {coinSearching ? (
                      <Loader2
                        aria-hidden="true"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-[#0F766E]"
                      />
                    ) : null}

                    {coinSearchResults.length > 0 ? (
                      <ul
                        role="listbox"
                        aria-label="Hasil pencarian CoinGecko"
                        className="absolute z-20 mt-1 max-h-48 w-full divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg"
                      >
                        {coinSearchResults.map((c) => (
                          <li key={c.id}>
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectCryptoPreset({
                                  coinId: c.id,
                                  symbol: c.symbol,
                                  name: c.name,
                                })
                              }
                              className="cursor-pointer flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                            >
                              <span>
                                <strong className="font-semibold text-slate-900">
                                  {c.symbol}
                                </strong>{" "}
                                <span className="text-slate-600">{c.name}</span>
                              </span>
                              {c.marketCapRank ? (
                                <span className="rounded-sm bg-slate-100 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-600">
                                  Rank #{c.marketCapRank}
                                </span>
                              ) : null}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {SUPPORTED_FIAT_CURRENCIES.map((f) => {
                    const active = selectedFiat === f.code;
                    return (
                      <button
                        key={f.code}
                        type="button"
                        onClick={() => setSelectedFiat(f.code)}
                        className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          active
                            ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {f.code} ({f.prefix})
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Mode Simpan & Quantity + Location + Cost Price */}
              {assetKind === "crypto" && matchedExistingSpotAsset ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
                  <span className="text-slate-600 tabular-nums">
                    Saldo {matchedExistingSpotAsset.symbol} saat ini:{" "}
                    <strong className="text-slate-900">
                      {matchedExistingSpotAsset.quantity.toLocaleString("en-US", {
                        maximumFractionDigits: 8,
                      })}
                    </strong>
                    {matchedExistingSpotAsset.avgBuyUsd
                      ? ` • Cost Price ${fmtUsd(matchedExistingSpotAsset.avgBuyUsd)}`
                      : ""}
                  </span>
                  <div className="inline-flex rounded-md bg-white p-0.5 ring-1 ring-inset ring-slate-200">
                    <button
                      type="button"
                      onClick={() => setSpotSaveMode("overwrite")}
                      className={`cursor-pointer rounded px-2 py-0.5 font-semibold transition-colors ${
                        spotSaveMode === "overwrite"
                          ? "bg-[#0F766E] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Set / Timpa Saldo
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpotSaveMode("dca")}
                      className={`cursor-pointer rounded px-2 py-0.5 font-semibold transition-colors ${
                        spotSaveMode === "dca"
                          ? "bg-[#0F766E] text-white"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Tambah Beli / DCA
                    </button>
                  </div>
                </div>
              ) : null}

              <div
                className={`grid grid-cols-1 gap-3 ${
                  assetKind === "crypto" ? "sm:grid-cols-3" : "sm:grid-cols-2"
                }`}
              >
                <div>
                  <label
                    htmlFor="asset-qty-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {assetKind === "fiat"
                      ? `Saldo (${selectedFiat})`
                      : spotSaveMode === "dca" && matchedExistingSpotAsset
                        ? `Beli Tambah (${selectedSymbol})`
                        : `Jumlah Koin (${selectedSymbol})`}
                  </label>
                  <input
                    id="asset-qty-input"
                    type="text"
                    inputMode="decimal"
                    required
                    value={assetQtyInput}
                    onChange={(e) => setAssetQtyInput(e.target.value)}
                    placeholder={
                      assetKind === "fiat"
                        ? selectedFiat === "IDR"
                          ? "2500000"
                          : "250"
                        : "1.75791656"
                    }
                    className={`${INPUT_CLASS} font-semibold tabular-nums`}
                  />
                </div>

                <div>
                  <label
                    htmlFor="asset-location-input"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {assetKind === "fiat"
                      ? "Bank / E-Wallet"
                      : "Exchange / Wallet"}
                  </label>
                  <input
                    id="asset-location-input"
                    type="text"
                    value={assetLocation}
                    onChange={(e) => setAssetLocation(e.target.value)}
                    placeholder={
                      assetKind === "fiat"
                        ? "BCA / Seabank / Jago"
                        : "Binance Spot / Phantom"
                    }
                    className={INPUT_CLASS}
                  />
                </div>

                {assetKind === "crypto" ? (
                  <div>
                    <label
                      htmlFor="asset-avg-buy"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      {spotSaveMode === "dca" && matchedExistingSpotAsset
                        ? "Harga Beli Baru ($)"
                        : "Cost Price ($/koin)"}
                    </label>
                    <input
                      id="asset-avg-buy"
                      type="text"
                      inputMode="decimal"
                      value={assetAvgBuyInput}
                      onChange={(e) => setAssetAvgBuyInput(e.target.value)}
                      placeholder="Contoh: 65.2"
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>
                ) : null}
              </div>

              {/* Live Realtime Valuation Preview Box */}
              {assetKind === "crypto" ? (
                <div className="rounded-lg bg-[#F0FDFA] p-3 text-xs text-slate-800 ring-1 ring-inset ring-[#0F766E]/20 space-y-2 tabular-nums">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#0F766E]">
                    <span>
                      {previewAssetValuation.priceUnavailable
                        ? `Harga live ${selectedSymbol} belum termuat`
                        : `Harga Live ${selectedSymbol}: ${fmtUsd(
                            previewAssetValuation.unitPriceUsd
                          )} (${formatIdr(previewAssetValuation.unitPriceIdr)})`}
                    </span>
                    {spotSaveMode === "dca" &&
                    matchedExistingSpotAsset &&
                    parsedAssetQty > 0 ? (
                      <span className="font-semibold">
                        Total baru:{" "}
                        {effectiveSpotPreview.totalQty.toLocaleString("en-US", {
                          maximumFractionDigits: 8,
                        })}{" "}
                        {selectedSymbol} • Cost{" "}
                        {fmtUsd(effectiveSpotPreview.newCostPrice)}
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 pt-1 border-t border-[#0F766E]/15">
                    <div>
                      <p className="text-[10px] text-slate-500">
                        Modal Beli (Cost Basis)
                      </p>
                      <p className="font-semibold text-slate-900">
                        {previewAssetValuation.costBasisUsd !== null
                          ? fmtUsd(previewAssetValuation.costBasisUsd)
                          : "—"}
                      </p>
                      {previewAssetValuation.costBasisUsd !== null ? (
                        <p className="text-[10px] text-slate-500">
                          {formatIdr(previewAssetValuation.costBasisUsd * usdToIdr)}
                        </p>
                      ) : null}
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">
                        Nilai Live Sekarang
                      </p>
                      <p className="font-semibold text-slate-900">
                        {previewAssetValuation.priceUnavailable
                          ? "Belum termuat"
                          : fmtUsd(previewAssetValuation.valueUsd)}
                      </p>
                      {!previewAssetValuation.priceUnavailable ? (
                        <p className="text-[10px] text-slate-500">
                          {formatIdr(previewAssetValuation.valueIdr)}
                        </p>
                      ) : null}
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">
                        Unrealized PnL
                      </p>
                      {previewAssetValuation.unrealizedPnlUsd !== null ? (
                        <p
                          className={`font-semibold ${
                            previewAssetValuation.unrealizedPnlUsd >= 0
                              ? "text-emerald-700"
                              : "text-red-700"
                          }`}
                        >
                          {fmtUsd(previewAssetValuation.unrealizedPnlUsd, true)}
                          {previewAssetValuation.unrealizedPnlPct !== null
                            ? ` (${previewAssetValuation.unrealizedPnlPct >= 0 ? "+" : ""}${previewAssetValuation.unrealizedPnlPct.toFixed(2)}%)`
                            : ""}
                        </p>
                      ) : (
                        <p className="font-semibold text-slate-400">—</p>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F0FDFA] px-3 py-2 text-xs text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/20 tabular-nums">
                  <span>
                    Kurs {selectedFiat}: {fmtUsd(previewAssetValuation.unitPriceUsd)}
                  </span>
                  <strong className="font-semibold">
                    Nilai: {formatIdr(previewAssetValuation.valueIdr)} (
                    {fmtUsd(previewAssetValuation.valueUsd)})
                  </strong>
                </div>
              )}

              <button
                type="submit"
                disabled={assetSaving || !(parsedAssetQty > 0)}
                className="cursor-pointer flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] py-2.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-45 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
              >
                {assetSaving ? (
                  <Loader2
                    aria-hidden="true"
                    className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                  />
                ) : (
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                <span>
                  {assetKind === "crypto" &&
                  spotSaveMode === "dca" &&
                  matchedExistingSpotAsset
                    ? `Gabung Beli / DCA ${selectedSymbol}`
                    : editingAssetId
                      ? "Simpan Perubahan Saldo"
                      : "Simpan ke Aset Terkini"}
                </span>
              </button>
            </form>

            {/* Holdings List */}
            {evaluatedAssets.rows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-8 px-4 text-center">
                <p className="text-xs font-medium text-slate-800">
                  Belum ada aset Fiat atau Crypto tercatat
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Tambahkan saldo Rupiah (BCA/Seabank), USDT, BTC, SOL, atau
                  koin apa pun di atas untuk memantau total aset realtime.
                </p>
              </div>
            ) : (
              <ul
                role="list"
                className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden"
              >
                {evaluatedAssets.rows.map((row) => {
                  const { asset } = row;
                  const pos24h = (row.change24hPct ?? 0) >= 0;
                  return (
                    <li
                      key={asset.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs hover:bg-slate-50/80"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-display text-xs font-bold text-white"
                          style={{ backgroundColor: asset.color }}
                          aria-hidden="true"
                        >
                          {asset.symbol.slice(0, 4)}
                        </span>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">
                              {asset.symbol}
                            </span>
                            <span className="text-slate-500 truncate">
                              {asset.name}
                            </span>
                            <span className="rounded-sm bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {asset.location}
                            </span>
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-slate-500">
                            <span>
                              Saldo:{" "}
                              <strong className="font-medium text-slate-700">
                                {asset.kind === "fiat" && asset.symbol === "IDR"
                                  ? formatIdr(asset.quantity)
                                  : `${asset.quantity.toLocaleString("en-US", {
                                      maximumFractionDigits: 8,
                                    })} ${asset.symbol}`}
                              </strong>
                            </span>

                            {asset.kind === "crypto" ? (
                              <>
                                <span>•</span>
                                <span>
                                  {row.priceUnavailable
                                    ? "Harga live belum termuat"
                                    : `Harga ${fmtUsd(row.unitPriceUsd)}`}
                                </span>
                                {row.change24hPct !== null ? (
                                  <span
                                    className={`inline-flex items-center gap-0.5 font-medium ${
                                      pos24h
                                        ? "text-emerald-700"
                                        : "text-red-700"
                                    }`}
                                  >
                                    {pos24h ? (
                                      <TrendingUp
                                        aria-hidden="true"
                                        className="h-3 w-3"
                                      />
                                    ) : (
                                      <TrendingDown
                                        aria-hidden="true"
                                        className="h-3 w-3"
                                      />
                                    )}
                                    <span>
                                      {pos24h ? "+" : ""}
                                      {row.change24hPct.toFixed(2)}%
                                    </span>
                                  </span>
                                ) : null}
                              </>
                            ) : null}
                          </div>

                          {asset.kind === "crypto" &&
                          asset.avgBuyUsd !== null &&
                          asset.avgBuyUsd > 0 &&
                          row.costBasisUsd !== null ? (
                            <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                              Cost Price:{" "}
                              <strong className="font-medium text-slate-700">
                                {fmtUsd(asset.avgBuyUsd)}
                              </strong>{" "}
                              • Modal:{" "}
                              <strong className="font-medium text-slate-700">
                                {fmtUsd(row.costBasisUsd)}
                              </strong>
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 ml-auto">
                        <div className="text-right tabular-nums">
                          <p className="font-display text-sm font-semibold text-slate-900">
                            {row.priceUnavailable
                              ? "Harga —"
                              : fmtPrimary(row.valueUsd)}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {row.priceUnavailable
                              ? "Muat ulang harga"
                              : fmtSecondary(row.valueUsd)}
                          </p>
                          {row.unrealizedPnlUsd !== null ? (
                            <p
                              className={`text-[11px] font-semibold ${
                                row.unrealizedPnlUsd >= 0
                                  ? "text-emerald-700"
                                  : "text-red-700"
                              }`}
                            >
                              Unrealized PnL:{" "}
                              {fmtUsd(row.unrealizedPnlUsd, true)}
                              {row.unrealizedPnlPct !== null
                                ? ` (${row.unrealizedPnlPct >= 0 ? "+" : ""}${row.unrealizedPnlPct.toFixed(2)}%)`
                                : ""}
                            </p>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEditAsset(asset)}
                            aria-label={`Ubah saldo ${asset.symbol}`}
                            className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                          >
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAsset(asset.id)}
                            aria-label={`Hapus aset ${asset.symbol}`}
                            className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}
