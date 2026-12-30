"use client";

import { useState, useMemo } from "react";
import { COMMON_SETUP_TAGS, MARGIN_SOURCE_META } from "@/lib/exchanges";
import { calculateDualPnl, estimateGrossPnlFromPrices } from "@/lib/pnl";
import type {
  CexAccount,
  DisciplineCounters,
  GoalPocket,
  MarginSource,
  Trade,
  TradeSide,
  Voucher,
} from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
import {
  AlertTriangle,
  BellRing,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  ShieldAlert,
  Target,
} from "lucide-react";

const QUICK_PAIRS = [
  "BTC/USDT",
  "ETH/USDT",
  "SOL/USDT",
  "XRP/USDT",
  "DOGE/USDT",
  "SUI/USDT",
];

interface TradeModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (result?: {
    insertedTrade?: Trade;
    targetPocketId: string | null;
  }) => void | Promise<void>;
  accounts: CexAccount[];
  vouchers: Voucher[];
  defaultAccountId?: string;
  counters?: DisciplineCounters;
  pockets?: GoalPocket[];
  activePocketId?: string | null;
}

const INPUT_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1";

export function TradeModal({
  open,
  onClose,
  onSaved,
  accounts,
  vouchers,
  defaultAccountId,
  counters,
  pockets = [],
  activePocketId = null,
}: TradeModalProps) {
  const initialAcc =
    accounts.find((a) => a.id === defaultAccountId) ?? accounts[0] ?? null;

  const [accountId, setAccountId] = useState(initialAcc?.id ?? "");
  const [selectedPocketId, setSelectedPocketId] = useState(
    activePocketId ?? pockets[0]?.id ?? ""
  );
  const [unlockOverride, setUnlockOverride] = useState(false);
  const isWeeklyLocked = Boolean(counters?.isDailyLockedByWeekly);
  const isWeeklyLockByLoss =
    counters?.dailyWeeklyLockReason === "weekly_loss_breached";
  const [symbol, setSymbol] = useState("BTC/USDT");
  const [side, setSide] = useState<TradeSide>("long");
  const [leverage, setLeverage] = useState("20");
  const [marginSource, setMarginSource] = useState<MarginSource>(
    initialAcc?.default_margin_source ?? "real"
  );
  const [voucherId, setVoucherId] = useState<string>("");
  const [grossPnl, setGrossPnl] = useState("");
  const [feeTotal, setFeeTotal] = useState("0");
  const [marginReal, setMarginReal] = useState("");
  const [marginVoucher, setMarginVoucher] = useState("");
  const [voucherCoveragePct, setVoucherCoveragePct] = useState("50");
  const [showPrices, setShowPrices] = useState(false);
  const [entryPrice, setEntryPrice] = useState("");
  const [exitPrice, setExitPrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [setupTag, setSetupTag] = useState("");
  const [notes, setNotes] = useState("");
  const [manualOverride, setManualOverride] = useState(false);
  const [manualRealPnl, setManualRealPnl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeAccountId = accountId || accounts[0]?.id || "";
  const accountVouchers = useMemo(
    () =>
      vouchers.filter(
        (v) => v.account_id === activeAccountId && v.status === "active"
      ),
    [vouchers, activeAccountId]
  );

  const selectedVoucher = useMemo(
    () => accountVouchers.find((v) => v.id === voucherId) ?? null,
    [accountVouchers, voucherId]
  );

  const computedGross = useMemo(() => {
    if (grossPnl !== "") return Number(grossPnl) || 0;
    return (
      estimateGrossPnlFromPrices({
        side,
        entryPrice: Number(entryPrice) || null,
        exitPrice: Number(exitPrice) || null,
        quantity: Number(quantity) || null,
        marginTotal: (Number(marginReal) || 0) + (Number(marginVoucher) || 0),
        leverage: Number(leverage) || 10,
      }) ?? 0
    );
  }, [
    grossPnl,
    side,
    entryPrice,
    exitPrice,
    quantity,
    marginReal,
    marginVoucher,
    leverage,
  ]);

  const previewDual = useMemo(() => {
    const cov =
      marginSource === "trial_fund"
        ? 100
        : marginSource === "real"
          ? 0
          : Number(voucherCoveragePct) || 50;

    return calculateDualPnl({
      grossPnl: computedGross,
      feeTotal: Number(feeTotal) || 0,
      marginSource,
      marginReal: Number(marginReal) || 0,
      marginVoucher: Number(marginVoucher) || 0,
      voucherCoveragePct: cov,
      profitWithdrawable: selectedVoucher
        ? selectedVoucher.profit_withdrawable
        : true,
      isManualOverride: manualOverride,
      manualRealNetPnl: manualOverride ? Number(manualRealPnl) || 0 : null,
    });
  }, [
    computedGross,
    feeTotal,
    marginSource,
    marginReal,
    marginVoucher,
    voucherCoveragePct,
    selectedVoucher,
    manualOverride,
    manualRealPnl,
  ]);

  function handleAccountChange(nextId: string) {
    setAccountId(nextId);
    setVoucherId("");
    const acc = accounts.find((a) => a.id === nextId);
    if (acc) {
      setMarginSource(acc.default_margin_source);
    }
  }

  function handleSelectVoucher(vId: string) {
    setVoucherId(vId);
    const v = accountVouchers.find((item) => item.id === vId);
    if (v) {
      if (
        v.voucher_type === "trial_fund" ||
        v.voucher_type === "locked_bonus"
      ) {
        setMarginSource("trial_fund");
      } else if (v.voucher_type === "loss_rebate") {
        setMarginSource("loss_rebate");
        setVoucherCoveragePct(String(v.coverage_pct));
      } else if (v.voucher_type === "fee_rebate") {
        setMarginSource("fee_rebate");
        setVoucherCoveragePct(String(v.coverage_pct));
      }
      const rem = Math.max(0, Number(v.amount) - Number(v.used_amount));
      if (!marginVoucher) {
        setMarginVoucher(String(rem));
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAccountId) {
      setError("Tambahkan minimal 1 Akun CEX terlebih dahulu.");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const cov =
        marginSource === "trial_fund"
          ? 100
          : marginSource === "real"
            ? 0
            : Number(voucherCoveragePct) || 50;

      const res = await fetch("/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: activeAccountId,
          voucherId: voucherId || null,
          symbol,
          side,
          status: "closed",
          leverage: Number(leverage) || 10,
          marginSource,
          marginReal: Number(marginReal) || 0,
          marginVoucher: Number(marginVoucher) || 0,
          voucherCoveragePct: cov,
          grossPnl: computedGross,
          feeTotal: Number(feeTotal) || 0,
          entryPrice: entryPrice ? Number(entryPrice) : null,
          exitPrice: exitPrice ? Number(exitPrice) : null,
          quantity: quantity ? Number(quantity) : null,
          setupTag: setupTag || null,
          notes: notes || null,
          isManualPnlOverride: manualOverride,
          manualRealNetPnl: manualOverride
            ? Number(manualRealPnl) || 0
            : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan trade");
      }

      await onSaved({
        insertedTrade: json.trade as Trade | undefined,
        targetPocketId: selectedPocketId || null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Catat Transaksi Closed Trade"
      subtitle="Pisahkan hasil strategi murni dari dampak ke dompet uang asli."
      maxWidthClass="max-w-xl"
    >
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      ) : null}

      {counters && counters.dailyRrReminder.kind !== "none" ? (
        <div
          role={counters.isDailyLockedOut ? "alert" : "status"}
          className={`mb-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${
            counters.dailyRrReminder.severity === "danger"
              ? "border-red-200 bg-red-50 text-red-800"
              : counters.dailyRrReminder.severity === "positive"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : "border-amber-200 bg-amber-50 text-[#B45309]"
          }`}
        >
          {counters.dailyRrReminder.severity === "danger" ? (
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          ) : counters.dailyRrReminder.severity === "positive" ? (
            <BellRing aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <div>
            <p className="font-semibold">{counters.dailyRrReminder.title}</p>
            <p className="mt-0.5">{counters.dailyRrReminder.actionHint}</p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="tr-account"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Akun CEX
            </label>
            <select
              id="tr-account"
              value={activeAccountId}
              onChange={(e) => handleAccountChange(e.target.value)}
              className={INPUT_CLASS}
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.exchange_name} — {acc.account_label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="tr-symbol"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Pair / Kontrak
            </label>
            <input
              id="tr-symbol"
              type="text"
              required
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              placeholder="BTC/USDT"
              className={INPUT_CLASS}
            />
          </div>
        </div>

        {/* Quick pair buttons (rounded-md, never pill spam) */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pair populer">
          {QUICK_PAIRS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={symbol === p}
              onClick={() => setSymbol(p)}
              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                symbol === p
                  ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              {p}
            </button>
          ))}
        </div>

        {/* Side & Leverage */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <fieldset>
            <legend className="block text-xs font-medium text-slate-700 mb-1">
              Arah Posisi
            </legend>
            <div className="grid grid-cols-2 gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                aria-pressed={side === "long"}
                onClick={() => setSide("long")}
                className={`cursor-pointer rounded-sm py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  side === "long"
                    ? "bg-emerald-700 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                LONG ↑
              </button>
              <button
                type="button"
                aria-pressed={side === "short"}
                onClick={() => setSide("short")}
                className={`cursor-pointer rounded-sm py-1.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  side === "short"
                    ? "bg-red-700 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                SHORT ↓
              </button>
            </div>
          </fieldset>

          <div>
            <label
              htmlFor="tr-leverage"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Leverage (x)
            </label>
            <div className="flex gap-1.5">
              <input
                id="tr-leverage"
                type="number"
                min="1"
                max="500"
                value={leverage}
                onChange={(e) => setLeverage(e.target.value)}
                className="w-20 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm tabular-nums text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              />
              <div className="flex flex-1 items-center gap-1">
                {["10", "20", "50", "100"].map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    aria-pressed={leverage === lv}
                    onClick={() => setLeverage(lv)}
                    className={`cursor-pointer rounded-md border px-2 py-1.5 text-xs font-medium tabular-nums transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                      leverage === lv
                        ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {lv}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Margin Source Selection */}
        <fieldset className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-3">
          <legend className="px-1 text-xs font-semibold text-slate-800">
            Sumber Margin &amp; Skema Voucher
          </legend>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {(
              [
                "real",
                "trial_fund",
                "loss_rebate",
                "fee_rebate",
                "mixed",
              ] as MarginSource[]
            ).map((ms) => {
              const meta = MARGIN_SOURCE_META[ms];
              const active = marginSource === ms;
              return (
                <button
                  key={ms}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMarginSource(ms)}
                  className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                    active
                      ? "border-[#0F766E] bg-white text-[#0F766E] font-semibold"
                      : "border-slate-200 bg-white text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-600">
            {MARGIN_SOURCE_META[marginSource]?.description}
          </p>

          {accountVouchers.length > 0 ? (
            <div>
              <label
                htmlFor="tr-voucher"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Potong dari Kuota Voucher Aktif (Opsional)
              </label>
              <select
                id="tr-voucher"
                value={voucherId}
                onChange={(e) => handleSelectVoucher(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">-- Tanpa link voucher spesifik --</option>
                {accountVouchers.map((v) => {
                  const rem = Math.max(
                    0,
                    Number(v.amount) - Number(v.used_amount)
                  );
                  return (
                    <option key={v.id} value={v.id}>
                      {v.title} (Sisa ${rem.toFixed(2)} • Cover{" "}
                      {v.coverage_pct}%)
                    </option>
                  );
                })}
              </select>
            </div>
          ) : null}

          {marginSource !== "real" ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {marginSource === "mixed" ? (
                <div>
                  <label
                    htmlFor="tr-margin-real"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Margin Asli ($)
                  </label>
                  <input
                    id="tr-margin-real"
                    type="number"
                    step="any"
                    min="0"
                    value={marginReal}
                    onChange={(e) => setMarginReal(e.target.value)}
                    placeholder="20"
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="tr-margin-voucher"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Batas Voucher ($)
                </label>
                <input
                  id="tr-margin-voucher"
                  type="number"
                  step="any"
                  min="0"
                  value={marginVoucher}
                  onChange={(e) => setMarginVoucher(e.target.value)}
                  placeholder="Opsional (50)"
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>

              {marginSource === "loss_rebate" ||
              marginSource === "fee_rebate" ||
              marginSource === "mixed" ? (
                <div>
                  <label
                    htmlFor="tr-cov-pct"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Cover Loss/Fee (%)
                  </label>
                  <input
                    id="tr-cov-pct"
                    type="number"
                    min="1"
                    max="100"
                    value={voucherCoveragePct}
                    onChange={(e) => setVoucherCoveragePct(e.target.value)}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </fieldset>

        {/* Gross PnL & Fee */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="tr-gross-pnl"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Closed Gross PnL (USDT)
            </label>
            <input
              id="tr-gross-pnl"
              type="number"
              step="any"
              value={grossPnl}
              onChange={(e) => setGrossPnl(e.target.value)}
              placeholder="Contoh: 45.5 atau -25"
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="tr-fee"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Total Fee / Funding (USDT)
            </label>
            <input
              id="tr-fee"
              type="number"
              step="any"
              min="0"
              value={feeTotal}
              onChange={(e) => setFeeTotal(e.target.value)}
              placeholder="0.00"
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        {/* Optional Entry / Exit prices */}
        <div>
          <button
            type="button"
            aria-expanded={showPrices}
            onClick={() => setShowPrices((v) => !v)}
            className="cursor-pointer inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
          >
            {showPrices ? (
              <ChevronUp aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span>Detail Harga Entry / Exit &amp; Qty (opsional)</span>
          </button>

          {showPrices ? (
            <div className="mt-2 grid grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="tr-entry"
                  className="block text-xs text-slate-600 mb-1"
                >
                  Entry Price
                </label>
                <input
                  id="tr-entry"
                  type="number"
                  step="any"
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
              <div>
                <label
                  htmlFor="tr-exit"
                  className="block text-xs text-slate-600 mb-1"
                >
                  Exit Price
                </label>
                <input
                  id="tr-exit"
                  type="number"
                  step="any"
                  value={exitPrice}
                  onChange={(e) => setExitPrice(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
              <div>
                <label
                  htmlFor="tr-qty"
                  className="block text-xs text-slate-600 mb-1"
                >
                  Qty Kontrak
                </label>
                <input
                  id="tr-qty"
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* Live Dual-PnL Reconciliation Box */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-md border border-slate-200 bg-white p-2">
              <div className="text-[11px] font-medium text-slate-600">
                Pure Skill PnL
              </div>
              <div
                className={`mt-0.5 text-sm font-semibold tabular-nums ${
                  previewDual.rawNetPnl >= 0
                    ? "text-emerald-700"
                    : "text-red-700"
                }`}
              >
                {previewDual.rawNetPnl >= 0 ? "+" : "-"}$
                {Math.abs(previewDual.rawNetPnl).toFixed(2)}
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-2">
              <div className="text-[11px] font-medium text-slate-600">
                Tameng Voucher
              </div>
              <div className="mt-0.5 text-sm font-semibold tabular-nums text-[#B45309]">
                +${previewDual.voucherAbsorbedLoss.toFixed(2)}
              </div>
            </div>

            <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] p-2">
              <div className="text-[11px] font-medium text-[#0F766E]">
                Dampak Uang Asli
              </div>
              <div
                className={`mt-0.5 text-sm font-semibold tabular-nums ${
                  previewDual.realNetPnl >= 0
                    ? "text-emerald-700"
                    : "text-red-700"
                }`}
              >
                {previewDual.realNetPnl >= 0 ? "+" : "-"}$
                {Math.abs(previewDual.realNetPnl).toFixed(2)}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                id="tr-manual-override"
                type="checkbox"
                checked={manualOverride}
                onChange={(e) => setManualOverride(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <label
                htmlFor="tr-manual-override"
                className="cursor-pointer text-xs text-slate-600"
              >
                Override manual dampak Uang Asli
              </label>
            </div>

            {manualOverride ? (
              <div>
                <label htmlFor="tr-manual-val" className="sr-only">
                  Nominal Real PnL Manual
                </label>
                <input
                  id="tr-manual-val"
                  type="number"
                  step="any"
                  value={manualRealPnl}
                  onChange={(e) => setManualRealPnl(e.target.value)}
                  placeholder="Real PnL ($)"
                  className="w-28 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs tabular-nums text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                />
              </div>
            ) : null}
          </div>

          {/* Live Post-Trade Daily Dollar Projection Reminder */}
          {counters && previewDual.realNetPnl !== 0 ? (
            (() => {
              const tradeUsd = Math.round(previewDual.realNetPnl * 100) / 100;
              const projectedPnl =
                Math.round(
                  (counters.todayRealPnl + previewDual.realNetPnl) * 100
                ) / 100;
              const projectedWeekPnl =
                Math.round(
                  (counters.weekRealPnl + previewDual.realNetPnl) * 100
                ) / 100;

              if (
                counters.weeklyMaxLossUsd > 0 &&
                projectedWeekPnl <= -counters.weeklyMaxLossUsd
              ) {
                return (
                  <div className="mt-2.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 tabular-nums">
                    <strong>STOP MINGGU INI (Batas Rugi Mingguan):</strong>{" "}
                    Transaksi ini (-${Math.abs(tradeUsd).toFixed(2)}) membuat
                    total Minggu Ini menjadi{" "}
                    <strong>-${Math.abs(projectedWeekPnl).toFixed(2)}</strong>{" "}
                    (melewati batas aman mingguan -$
                    {counters.weeklyMaxLossUsd.toFixed(2)}).
                  </div>
                );
              }

              if (
                counters.dailyMaxLossUsd > 0 &&
                projectedPnl <= -counters.dailyMaxLossUsd
              ) {
                return (
                  <div className="mt-2.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 tabular-nums">
                    <strong>STOP HARI INI (Batas Rugi Harian):</strong>{" "}
                    Transaksi ini (-${Math.abs(tradeUsd).toFixed(2)}) membuat
                    total Hari Ini menjadi{" "}
                    <strong>-${Math.abs(projectedPnl).toFixed(2)}</strong>{" "}
                    (melewati batas rugi harian -$
                    {counters.dailyMaxLossUsd.toFixed(2)}).
                  </div>
                );
              }

              if (
                counters.oneRUsd > 0 &&
                previewDual.realNetPnl < -counters.oneRUsd * 1.05
              ) {
                return (
                  <div className="mt-2.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-[#B45309] tabular-nums">
                    <strong>Reminder Batas per Trade:</strong> Rugi uang asli
                    posisi ini (-${Math.abs(tradeUsd).toFixed(2)}) melebihi
                    batas maksimal -${counters.oneRUsd.toFixed(2)} per trade.
                  </div>
                );
              }

              if (
                (counters.guardrailMode === "hybrid" ||
                  counters.guardrailMode === "weekly") &&
                counters.weeklyTargetUsd > 0 &&
                projectedWeekPnl >= counters.weeklyTargetUsd
              ) {
                return (
                  <div className="mt-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 tabular-nums">
                    <strong>CUKUP MINGGU INI (Target Mingguan):</strong>{" "}
                    Transaksi ini (+${Math.abs(tradeUsd).toFixed(2)}) membawa
                    profit Minggu Ini ke{" "}
                    <strong>+${projectedWeekPnl.toFixed(2)}</strong> (mencapai
                    target +${counters.weeklyTargetUsd.toFixed(2)}). Waktunya
                    amankan profit &amp; stop overtrade!
                  </div>
                );
              }

              if (
                (counters.guardrailMode === "hybrid" ||
                  counters.guardrailMode === "daily") &&
                counters.dailyTargetUsd > 0 &&
                projectedPnl >= counters.dailyTargetUsd
              ) {
                return (
                  <div className="mt-2.5 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 tabular-nums">
                    <strong>CUKUP HARI INI (Target Harian):</strong> Transaksi
                    ini (+${Math.abs(tradeUsd).toFixed(2)}) membawa profit Hari
                    Ini ke <strong>+${projectedPnl.toFixed(2)}</strong>{" "}
                    (melampaui target +${counters.dailyTargetUsd.toFixed(2)}).
                    Siap amankan profit!
                  </div>
                );
              }

              return null;
            })()
          ) : null}
        </div>

        {/* Setup & Notes */}
        <div>
          <span className="block text-xs font-medium text-slate-700 mb-1.5">
            Tag Strategi
          </span>
          <div className="flex flex-wrap gap-1.5 mb-2.5" role="group" aria-label="Tag strategi">
            {COMMON_SETUP_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                aria-pressed={setupTag === tag}
                onClick={() => setSetupTag(setupTag === tag ? "" : tag)}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                  setupTag === tag
                    ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          <label
            htmlFor="tr-notes"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Catatan Jurnal
          </label>
          <textarea
            id="tr-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Alasan entry, evaluasi eksekusi, atau syarat turnover voucher..."
            className={INPUT_CLASS}
          />
        </div>

        {pockets.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA] p-3 sm:flex-row sm:items-center sm:justify-between">
            <label
              htmlFor="tr-target-pocket"
              className="flex items-center gap-2 text-xs font-semibold text-slate-900"
            >
              <Target
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-[#0F766E]"
              />
              <span>Masuk ke Kantong Target</span>
            </label>
            <select
              id="tr-target-pocket"
              value={selectedPocketId}
              onChange={(e) => setSelectedPocketId(e.target.value)}
              className="w-full sm:w-56 rounded-md border border-[#0F766E]/30 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              {pockets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Target ${p.targetUsd.toFixed(0)})
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {isWeeklyLocked ? (
          <div
            role="alert"
            className={`space-y-2.5 rounded-lg border p-3.5 text-xs ${
              isWeeklyLockByLoss
                ? "border-red-200 bg-red-50 text-red-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-900"
            }`}
          >
            <div className="flex items-start gap-2.5">
              <Lock aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {isWeeklyLockByLoss
                    ? "Mode Trade Dikunci — Batas Rugi Mingguan Terlewati"
                    : "Mode Trade Dikunci — Target Mingguan Sudah Tembus"}
                </p>
                <p>
                  {isWeeklyLockByLoss
                    ? "Minggu ini sudah menyentuh batas stop rugi. Istirahat sampai Senin depan agar modal tetap aman."
                    : "Profit minggu ini sudah cukup! Amankan hasil & jangan overtrade sampai Senin depan."}
                </p>
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-current/20 bg-white/80 px-2.5 py-2 text-[11px] font-medium text-slate-800">
              <input
                type="checkbox"
                checked={unlockOverride}
                onChange={(e) => setUnlockOverride(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
              />
              <span>
                Buka kunci sementara (hanya untuk catat trade lama yang ketinggalan)
              </span>
            </label>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={loading || (isWeeklyLocked && !unlockOverride)}
            className="cursor-pointer inline-flex items-center gap-2 rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            {loading ? (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
              />
            ) : isWeeklyLocked && !unlockOverride ? (
              <Lock aria-hidden="true" className="h-3.5 w-3.5" />
            ) : null}
            <span>
              {isWeeklyLocked && !unlockOverride
                ? "Terkunci sampai Senin"
                : "Simpan ke Buku Besar"}
            </span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
