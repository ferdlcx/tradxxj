"use client";

import { useMemo, useState } from "react";
import {
  buildAiScreenshotPrompt,
  parseAndDeduplicateSmartPaste,
  type SmartPasteRow,
} from "@/lib/smart-paste";
import { calculateDualPnl } from "@/lib/pnl";
import { getExchangePreset, MARGIN_SOURCE_META } from "@/lib/exchanges";
import type { CexAccount, MarginSource, Trade } from "@/lib/types";
import {
  X,
  Upload,
  Sparkles,
  Copy,
  Check,
  FileText,
  Loader2,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

const SAMPLE_MULTI_PASTE = `weex | BTC/USDT | LONG | 20 | -35.00 | 0 | trial_fund | 100 | 95400 | 94100 | 2026-12-14 09:15 | Bonus WEEX 50u
bybit | SOL/USDT | SHORT | 25 | +64.50 | 1.10 | real | 0 | 228.40 | 219.80 | 2026-12-14 09:42 | Breakout M15
gateio | ETH/USDT | LONG | 50 | +42.10 | 0.80 | trial_fund | 100 | 3510 | 3568 | 2026-12-14 10:05 | Profit voucher cair
weex | BTC/USDT | LONG | 20 | -35.00 | 0 | trial_fund | 100 | 95400 | 94100 | 2026-12-14 09:15 | Contoh baris duplikat (otomatis di-skip)`;

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (summaryMsg?: string) => void;
  accounts: CexAccount[];
  existingTrades: Trade[];
  defaultAccountId?: string;
}

export function CsvImportModal({
  open,
  onClose,
  onImported,
  accounts,
  existingTrades,
  defaultAccountId,
}: CsvImportModalProps) {
  const initialAcc =
    accounts.find((a) => a.id === defaultAccountId) ?? accounts[0] ?? null;

  const [fallbackExchangeId, setFallbackExchangeId] = useState(
    initialAcc?.exchange_id ?? "bybit"
  );
  const [defaultMargin, setDefaultMargin] = useState<MarginSource>(
    initialAcc?.default_margin_source ?? "real"
  );
  const [rawText, setRawText] = useState("");
  const [rows, setRows] = useState<SmartPasteRow[]>([]);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [showFormatSpec, setShowFormatSpec] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stats = useMemo(() => {
    let newCount = 0;
    let dupDbCount = 0;
    let dupBatchCount = 0;
    let selectedCount = 0;

    for (const r of rows) {
      if (r.dedupeStatus === "new") newCount++;
      else if (r.dedupeStatus === "duplicate_db") dupDbCount++;
      else if (r.dedupeStatus === "duplicate_batch") dupBatchCount++;
      if (r.selected) selectedCount++;
    }
    return { newCount, dupDbCount, dupBatchCount, selectedCount };
  }, [rows]);

  if (!open) return null;

  function runParse(nextText: string, exId: string, margin: MarginSource) {
    setRawText(nextText);
    setError(null);
    const parsed = parseAndDeduplicateSmartPaste({
      rawText: nextText,
      defaultExchangeId: exId,
      defaultMarginSource: margin,
      existingAccounts: accounts,
      existingTrades,
    });
    setRows(parsed);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "");
      runParse(content, fallbackExchangeId, defaultMargin);
    };
    reader.readAsText(file);
  }

  async function handleCopyAiPrompt() {
    const prompt = buildAiScreenshotPrompt(accounts);
    await navigator.clipboard.writeText(prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 3000);
  }

  function toggleRowSelection(idx: number) {
    setRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, selected: !r.selected } : r))
    );
  }

  function toggleRowMargin(idx: number) {
    const order: MarginSource[] = [
      "real",
      "trial_fund",
      "loss_rebate",
      "fee_rebate",
      "mixed",
    ];
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const nextSource =
          order[(order.indexOf(r.marginSource) + 1) % order.length];
        const cov =
          nextSource === "trial_fund" ? 100 : nextSource === "real" ? 0 : 50;
        const dual = calculateDualPnl({
          grossPnl: r.grossPnl,
          feeTotal: r.feeTotal,
          marginSource: nextSource,
          voucherCoveragePct: cov,
        });
        return {
          ...r,
          marginSource: nextSource,
          voucherCoveragePct: cov,
          rawNetPnl: dual.rawNetPnl,
          voucherAbsorbedLoss: dual.voucherAbsorbedLoss,
          realNetPnl: dual.realNetPnl,
        };
      })
    );
  }

  async function handleImport() {
    const selectedRows = rows.filter((r) => r.selected);
    if (selectedRows.length === 0) {
      setError("Tidak ada trade baru yang dipilih untuk disimpan.");
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const payloadTrades = selectedRows.map((r) => ({
        accountId: r.matchedAccountId,
        exchangeId: r.exchangeId,
        symbol: r.symbol,
        side: r.side,
        leverage: r.leverage,
        entryPrice: r.entryPrice,
        exitPrice: r.exitPrice,
        quantity: r.quantity,
        grossPnl: r.grossPnl,
        feeTotal: r.feeTotal,
        marginSource: r.marginSource,
        voucherCoveragePct: r.voucherCoveragePct,
        openedAt: r.openedAt,
        closedAt: r.closedAt,
        notes: r.notes,
        externalTradeId: r.externalTradeId,
      }));

      const res = await fetch("/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trades: payloadTrades,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan data multi-paste");
      }

      const skippedTotal =
        stats.dupDbCount +
        stats.dupBatchCount +
        (Number(json.skippedDuplicates) || 0);
      const autoAcc = Number(json.autoCreatedAccounts) || 0;

      const msgParts = [`Berhasil menyimpan ${json.count} trade baru`];
      if (skippedTotal > 0) {
        msgParts.push(`${skippedTotal} duplikat otomatis dilewati`);
      }
      if (autoAcc > 0) {
        msgParts.push(`${autoAcc} akun CEX baru dibuat otomatis`);
      }

      onImported(msgParts.join(" • "));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-3xl max-h-[93vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-white">
                Smart Multi-Paste &amp; AI Screenshot Importer
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Anti-Redundan 3 Lapis
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Mendukung hasil ekstraksi SS dari AI (lintas CEX sekaligus!),
              copy-paste langsung dari tabel CEX, maupun file CSV.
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

        {/* AI Screenshot Prompt Box */}
        <div className="mb-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Workflow Screenshot → AI → Multi-Paste</span>
            </div>
            <p className="text-[11px] text-slate-300">
              1. Klik <strong>Copy Prompt AI</strong> → 2. Kirim bareng banyak
              SS (Bybit/Binance/Gate/WEEX) ke ChatGPT/Gemini/Claude → 3. Paste
              hasilnya di bawah!
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyAiPrompt}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
          >
            {copiedPrompt ? (
              <>
                <Check className="w-4 h-4" />
                <span>Prompt Tersalin!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copy Prompt AI</span>
              </>
            )}
          </button>
        </div>

        <div className="space-y-3.5">
          {/* Fallback CEX & Margin if not specified in pasted text */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Default CEX (jika kolom CEX tidak ditulis di baris paste)
              </label>
              <select
                value={fallbackExchangeId}
                onChange={(e) => {
                  const nextEx = e.target.value;
                  setFallbackExchangeId(nextEx);
                  if (rawText) runParse(rawText, nextEx, defaultMargin);
                }}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.exchange_id}>
                    {a.exchange_name} ({a.account_label})
                  </option>
                ))}
                <option value="bybit">Bybit</option>
                <option value="binance">Binance</option>
                <option value="gateio">Gate.io</option>
                <option value="weex">WEEX</option>
                <option value="bitget">Bitget</option>
                <option value="mexc">MEXC</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400 mb-1">
                Default Tipe Margin (jika tidak tertulis di baris paste)
              </label>
              <select
                value={defaultMargin}
                onChange={(e) => {
                  const nextM = e.target.value as MarginSource;
                  setDefaultMargin(nextM);
                  if (rawText) runParse(rawText, fallbackExchangeId, nextM);
                }}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="real">Real Money (100%)</option>
                <option value="trial_fund">Trial Fund / Bonus Voucher</option>
                <option value="loss_rebate">Loss Cover Voucher (50%)</option>
                <option value="fee_rebate">Fee Rebate Voucher</option>
              </select>
            </div>
          </div>

          {/* Toolbar above textarea */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-slate-200 font-medium cursor-pointer hover:border-emerald-500/50">
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Upload .CSV</span>
                <input
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={() =>
                  runParse(
                    SAMPLE_MULTI_PASTE,
                    fallbackExchangeId,
                    defaultMargin
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-slate-300 hover:text-white cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-amber-400" />
                <span>Tes Contoh Multi-Paste</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowFormatSpec((v) => !v)}
              className="text-[11px] text-slate-400 hover:text-emerald-300 underline cursor-pointer"
            >
              {showFormatSpec ? "Sembunyikan Format Baku" : "Lihat Format Baku"}
            </button>
          </div>

          {showFormatSpec ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-[11px] text-slate-300 space-y-1.5 font-mono">
              <div className="text-emerald-300 font-sans font-semibold">
                Format Baku 12 Kolom (atau format singkat 5 kolom:{" "}
                <code>CEX | PAIR | SIDE | PNL | MARGIN</code>):
              </div>
              <div className="overflow-x-auto whitespace-nowrap text-slate-400">
                CEX | PAIR | SIDE | LEV | GROSS_PNL | FEE | MARGIN_TYPE |
                COVER_% | ENTRY | EXIT | TIME | NOTE
              </div>
              <div className="overflow-x-auto whitespace-nowrap text-amber-200/90">
                weex | BTC/USDT | LONG | 20 | -35.00 | 0 | trial_fund | 100 |
                95400 | 94100 | 2026-12-14 09:15 | Bonus 50u
              </div>
            </div>
          ) : null}

          <textarea
            rows={5}
            value={rawText}
            onChange={(e) =>
              runParse(e.target.value, fallbackExchangeId, defaultMargin)
            }
            placeholder={`Paste langsung di sini:\n• Hasil multi-baris dari AI (weex | BTC/USDT | LONG | 20 | -35 | 0 | trial_fund | ...)\n• Copy-paste tabel histori langsung dari web/app Bybit, Binance, Gate.io, WEEX\n• Atau teks CSV`}
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs font-mono text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
          />

          {/* Parsed Preview & Deduplication Table */}
          {rows.length > 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {stats.newCount} Baru
                  </span>
                  {stats.dupDbCount > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {stats.dupDbCount} Sudah Ada di DB (Di-skip)
                    </span>
                  ) : null}
                  {stats.dupBatchCount > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-300">
                      {stats.dupBatchCount} Duplikat Paste (Di-skip)
                    </span>
                  ) : null}
                </div>

                <span className="text-[11px] text-slate-400">
                  Klik badge margin untuk ganti Real ⇄ Voucher
                </span>
              </div>

              <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/70">
                {rows.map((r, idx) => {
                  const meta = MARGIN_SOURCE_META[r.marginSource];
                  const exPreset = getExchangePreset(r.exchangeId);
                  const isDup = r.dedupeStatus !== "new";

                  return (
                    <div
                      key={r.tempId}
                      className={`px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-xs transition ${
                        !r.selected ? "opacity-50 bg-slate-950/40" : ""
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={r.selected}
                          onChange={() => toggleRowSelection(idx)}
                          className="rounded border-slate-700 bg-slate-900 cursor-pointer"
                        />

                        {/* CEX Pill */}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 text-[10px] font-semibold text-slate-200 shrink-0">
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: exPreset.color }}
                          />
                          {r.exchangeName}
                          {!r.matchedAccountId ? (
                            <span className="text-emerald-400 ml-0.5">
                              +Baru
                            </span>
                          ) : null}
                        </span>

                        <span
                          className={`px-1.5 py-0.5 rounded font-bold text-[10px] uppercase shrink-0 ${
                            r.side === "long"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-rose-500/15 text-rose-400"
                          }`}
                        >
                          {r.side} {r.leverage}x
                        </span>

                        <span className="font-mono font-bold text-white truncate">
                          {r.symbol}
                        </span>

                        <button
                          type="button"
                          onClick={() => toggleRowMargin(idx)}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer shrink-0 ${meta.badgeClass}`}
                        >
                          {meta.shortLabel} ↻
                        </button>

                        {isDup ? (
                          <span
                            title={r.dedupeReason || ""}
                            className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold shrink-0"
                          >
                            {r.dedupeStatus === "duplicate_db"
                              ? "DUPLIKAT DB"
                              : "DUPLIKAT PASTE"}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-3 font-mono shrink-0 ml-auto">
                        <span className="text-slate-400 text-[11px]">
                          Raw: {r.rawNetPnl >= 0 ? "+" : ""}$
                          {r.rawNetPnl.toFixed(2)}
                        </span>
                        <span
                          className={`font-bold ${
                            r.realNetPnl > 0
                              ? "text-emerald-400"
                              : r.realNetPnl < 0
                                ? "text-rose-400"
                                : "text-slate-200"
                          }`}
                        >
                          Real: {r.realNetPnl >= 0 ? "+" : ""}$
                          {r.realNetPnl.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-800 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={loading || stats.selectedCount === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-xs font-bold transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Simpan {stats.selectedCount} Trade Unik</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
