"use client";

import { useState, useMemo } from "react";
import { COMMON_SETUP_TAGS, MARGIN_SOURCE_META } from "@/lib/exchanges";
import { calculateDualPnl, estimateGrossPnlFromPrices } from "@/lib/pnl";
import type { CexAccount, MarginSource, TradeSide, Voucher } from "@/lib/types";
import { X, Loader2, Sparkles, ChevronDown, ChevronUp } from "lucide-react";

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
  onSaved: () => void;
  accounts: CexAccount[];
  vouchers: Voucher[];
  defaultAccountId?: string;
}

export function TradeModal({
  open,
  onClose,
  onSaved,
  accounts,
  vouchers,
  defaultAccountId,
}: TradeModalProps) {
  const initialAcc =
    accounts.find((a) => a.id === defaultAccountId) ?? accounts[0] ?? null;

  const [accountId, setAccountId] = useState(initialAcc?.id ?? "");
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

  if (!open) return null;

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
      if (v.voucher_type === "trial_fund" || v.voucher_type === "locked_bonus") {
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
          manualRealNetPnl: manualOverride ? Number(manualRealPnl) || 0 : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan trade");
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-xl max-h-[93vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Catat Trade Baru (Quick Journal)
            </h2>
            <p className="text-xs text-slate-400">
              Otomatis pisahkan hasil Trading Skill vs dampak ke Uang Asli
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error ? (
          <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* CEX Account & Pair */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Akun CEX
              </label>
              <select
                value={activeAccountId}
                onChange={(e) => handleAccountChange(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.exchange_name} — {acc.account_label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Pair / Symbol
              </label>
              <input
                type="text"
                required
                value={symbol}
                onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                placeholder="BTC/USDT"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
          </div>

          {/* Quick pair pills */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PAIRS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setSymbol(p)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition cursor-pointer ${
                  symbol === p
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {/* Side & Leverage */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Posisi
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setSide("long")}
                  className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    side === "long"
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  LONG
                </button>
                <button
                  type="button"
                  onClick={() => setSide("short")}
                  className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                    side === "short"
                      ? "bg-rose-500 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  SHORT
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Leverage (x)
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={leverage}
                  onChange={(e) => setLeverage(e.target.value)}
                  className="w-20 rounded-xl border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-sm text-white font-mono"
                />
                <div className="flex-1 flex items-center gap-1 overflow-x-auto">
                  {["10", "20", "50", "100"].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => setLeverage(lv)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-mono border cursor-pointer ${
                        leverage === lv
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-slate-800 bg-slate-950 text-slate-400"
                      }`}
                    >
                      {lv}x
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Margin Source & Active Voucher Link */}
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-200 inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Tipe Margin / Skema Bonus Voucher
              </span>
            </div>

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
                    onClick={() => setMarginSource(ms)}
                    className={`px-2.5 py-2 rounded-xl border text-left text-xs font-medium transition cursor-pointer ${
                      active
                        ? "border-amber-400 bg-amber-500/20 text-white"
                        : "border-slate-800 bg-slate-950/80 text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-slate-400">
              {MARGIN_SOURCE_META[marginSource]?.description}
            </p>

            {accountVouchers.length > 0 ? (
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">
                  Hubungkan ke Voucher Aktif di CEX Ini (Opsional)
                </label>
                <select
                  value={voucherId}
                  onChange={(e) => handleSelectVoucher(e.target.value)}
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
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
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {marginSource === "mixed" ? (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Margin Uang Asli ($)
                    </label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={marginReal}
                      onChange={(e) => setMarginReal(e.target.value)}
                      placeholder="20"
                      className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                ) : null}

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Batas / Margin Voucher ($)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={marginVoucher}
                    onChange={(e) => setMarginVoucher(e.target.value)}
                    placeholder="Opsional (mis. 50)"
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>

                {marginSource === "loss_rebate" ||
                marginSource === "fee_rebate" ||
                marginSource === "mixed" ? (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Voucher Cover (%)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={voucherCoveragePct}
                      onChange={(e) => setVoucherCoveragePct(e.target.value)}
                      className="w-full rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Realized PnL & Fee Input */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Closed Gross PnL (USDT)
              </label>
              <input
                type="number"
                step="any"
                value={grossPnl}
                onChange={(e) => setGrossPnl(e.target.value)}
                placeholder="Misal: 45.5 atau -25"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Total Fee / Funding (USDT)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={feeTotal}
                onChange={(e) => setFeeTotal(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
          </div>

          {/* Optional Entry/Exit Price Calculator */}
          <div>
            <button
              type="button"
              onClick={() => setShowPrices((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              {showPrices ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>
                Detail Harga Entry / Exit &amp; Qty (opsional, otomatis hitung
                PnL jika Gross PnL dikosongkan)
              </span>
            </button>

            {showPrices ? (
              <div className="grid grid-cols-3 gap-2 mt-2">
                <input
                  type="number"
                  step="any"
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(e.target.value)}
                  placeholder="Entry Price"
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
                />
                <input
                  type="number"
                  step="any"
                  value={exitPrice}
                  onChange={(e) => setExitPrice(e.target.value)}
                  placeholder="Exit Price"
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
                />
                <input
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="Qty Coin"
                  className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-white font-mono"
                />
              </div>
            ) : null}
          </div>

          {/* Live Dual-PnL Preview Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-950 p-3.5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2 rounded-lg bg-slate-900/90">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Pure Skill PnL
                </div>
                <div
                  className={`text-sm font-bold font-mono mt-0.5 ${
                    previewDual.rawNetPnl >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {previewDual.rawNetPnl >= 0 ? "+" : ""}$
                  {previewDual.rawNetPnl.toFixed(2)}
                </div>
              </div>

              <div className="p-2 rounded-lg bg-slate-900/90">
                <div className="text-[10px] uppercase tracking-wider text-amber-400/90">
                  Ditanggung Voucher
                </div>
                <div className="text-sm font-bold font-mono text-amber-300 mt-0.5">
                  +${previewDual.voucherAbsorbedLoss.toFixed(2)}
                </div>
              </div>

              <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
                <div className="text-[10px] uppercase tracking-wider text-emerald-300">
                  Dampak Uang Asli
                </div>
                <div
                  className={`text-sm font-bold font-mono mt-0.5 ${
                    previewDual.realNetPnl >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {previewDual.realNetPnl >= 0 ? "+" : ""}$
                  {previewDual.realNetPnl.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={manualOverride}
                  onChange={(e) => setManualOverride(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900"
                />
                <span>Override manual dampak Uang Asli (aturan CEX khusus)</span>
              </label>
              {manualOverride ? (
                <input
                  type="number"
                  step="any"
                  value={manualRealPnl}
                  onChange={(e) => setManualRealPnl(e.target.value)}
                  placeholder="Real PnL ($)"
                  className="w-28 rounded-lg border border-emerald-500/40 bg-slate-900 px-2 py-1 text-xs text-white font-mono"
                />
              ) : null}
            </div>
          </div>

          {/* Setup Tags & Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Tag Strategi / Setup
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {COMMON_SETUP_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSetupTag(setupTag === tag ? "" : tag)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] border transition cursor-pointer ${
                    setupTag === tag
                      ? "border-sky-400 bg-sky-500/20 text-sky-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan eksekusi, alasan entry, atau syarat turnover voucher..."
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-800 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Simpan ke Jurnal</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
