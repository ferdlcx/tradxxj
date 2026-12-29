"use client";

import { useMemo, useState } from "react";
import {
  buildAiScreenshotPrompt,
  parseAndDeduplicateSmartPaste,
  type SmartPasteRow,
} from "@/lib/smart-paste";
import { calculateDualPnl } from "@/lib/pnl";
import { getExchangePreset, MARGIN_SOURCE_META } from "@/lib/exchanges";
import type {
  CexAccount,
  DisciplineCounters,
  GoalPocket,
  MarginSource,
  Trade,
} from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
import { DailyRrReminderBanner } from "./RiskTargetWorkspace";
import { Upload, Copy, Check, FileText, Loader2, Target } from "lucide-react";

const SAMPLE_MULTI_PASTE = `weex | BTC/USDT | LONG | 20 | -35.00 | 0 | trial_fund | 100 | 95400 | 94100 | 2026-12-14 09:15 | Bonus WEEX 50u
bybit | SOL/USDT | SHORT | 25 | +64.50 | 1.10 | real | 0 | 228.40 | 219.80 | 2026-12-14 09:42 | Breakout M15
gateio | ETH/USDT | LONG | 50 | +42.10 | 0.80 | trial_fund | 100 | 3510 | 3568 | 2026-12-14 10:05 | Profit voucher cair
weex | BTC/USDT | LONG | 20 | -35.00 | 0 | trial_fund | 100 | 95400 | 94100 | 2026-12-14 09:15 | Contoh duplikat otomatis di-skip`;

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (
    summaryMsg?: string,
    result?: { insertedTrades: Trade[]; targetPocketId: string | null }
  ) => void | Promise<void>;
  accounts: CexAccount[];
  existingTrades: Trade[];
  defaultAccountId?: string;
  counters?: DisciplineCounters;
  pockets?: GoalPocket[];
  activePocketId?: string | null;
}

const INPUT_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1";

export function CsvImportModal({
  open,
  onClose,
  onImported,
  accounts,
  existingTrades,
  defaultAccountId,
  counters,
  pockets = [],
  activePocketId = null,
}: CsvImportModalProps) {
  const initialAcc =
    accounts.find((a) => a.id === defaultAccountId) ?? accounts[0] ?? null;

  const [fallbackExchangeId, setFallbackExchangeId] = useState(
    initialAcc?.exchange_id ?? "bybit"
  );
  const [defaultMargin, setDefaultMargin] = useState<MarginSource>(
    initialAcc?.default_margin_source ?? "real"
  );
  const [selectedPocketId, setSelectedPocketId] = useState(
    activePocketId ?? pockets[0]?.id ?? ""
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
    let selectedRealPnlSum = 0;

    for (const r of rows) {
      if (r.dedupeStatus === "new") newCount++;
      else if (r.dedupeStatus === "duplicate_db") dupDbCount++;
      else if (r.dedupeStatus === "duplicate_batch") dupBatchCount++;
      if (r.selected) {
        selectedCount++;
        selectedRealPnlSum += Number(r.realNetPnl) || 0;
      }
    }
    return {
      newCount,
      dupDbCount,
      dupBatchCount,
      selectedCount,
      selectedRealPnlSum: Math.round(selectedRealPnlSum * 100) / 100,
    };
  }, [rows]);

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
    setTimeout(() => setCopiedPrompt(false), 2500);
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
      setError("Tidak ada baris baru yang dipilih untuk disimpan.");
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

      const msgParts = [`Tersimpan ${json.count} trade unik`];
      if (skippedTotal > 0) {
        msgParts.push(`${skippedTotal} baris duplikat dilewati`);
      }
      if (autoAcc > 0) {
        msgParts.push(`${autoAcc} sumber CEX baru dibuat otomatis`);
      }

      const insertedTrades = Array.isArray(json.trades)
        ? (json.trades as Trade[])
        : [];
      if (insertedTrades.length === 0) {
        setError(
          skippedTotal > 0
            ? `0 trade tersimpan (${skippedTotal} baris sudah ada di database / dilewati).`
            : "0 trade tersimpan. Silakan coba lagi atau periksa data baris."
        );
        return;
      }

      const targetPocket = pockets.find((p) => p.id === selectedPocketId);
      if (targetPocket) {
        msgParts.push(`masuk ke "${targetPocket.name}"`);
      }

      await onImported(msgParts.join(" • "), {
        insertedTrades,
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
      title="Multi-Paste & Ekstraksi Screenshot AI"
      subtitle="Konversi otomatis baris multi-CEX, salin-tempel tabel histori exchange, atau file CSV dengan deduplikasi 3 lapis."
      maxWidthClass="max-w-3xl"
    >
      {counters && counters.dailyRrReminder.kind !== "none" ? (
        <div className="mb-4">
          <DailyRrReminderBanner counters={counters} />
        </div>
      ) : null}

      {/* AI Prompt Workflow Banner */}
      <div className="mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold text-slate-900">
            Ekstraksi Screenshot CEX lewat AI (ChatGPT / Gemini / Claude)
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Salin prompt standar 12-kolom, kirim bersama screenshot posisi dari
            banyak CEX sekaligus, lalu tempel hasilnya di bawah.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyAiPrompt}
          className="cursor-pointer shrink-0 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115E59] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
        >
          {copiedPrompt ? (
            <>
              <Check aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Prompt Tersalin</span>
            </>
          ) : (
            <>
              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
              <span>Copy Prompt AI</span>
            </>
          )}
        </button>
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="mp-default-cex"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              CEX Default (bila tidak tertulis di baris teks)
            </label>
            <select
              id="mp-default-cex"
              value={fallbackExchangeId}
              onChange={(e) => {
                const nextEx = e.target.value;
                setFallbackExchangeId(nextEx);
                if (rawText) runParse(rawText, nextEx, defaultMargin);
              }}
              className={INPUT_CLASS}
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
            <label
              htmlFor="mp-default-margin"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Tipe Margin Default (bila tidak tertulis di baris teks)
            </label>
            <select
              id="mp-default-margin"
              value={defaultMargin}
              onChange={(e) => {
                const nextM = e.target.value as MarginSource;
                setDefaultMargin(nextM);
                if (rawText) runParse(rawText, fallbackExchangeId, nextM);
              }}
              className={INPUT_CLASS}
            >
              <option value="real">Real Money (100%)</option>
              <option value="trial_fund">Trial Fund / Bonus Voucher</option>
              <option value="loss_rebate">Loss Cover Voucher (50%)</option>
              <option value="fee_rebate">Fee Rebate Voucher</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="mp-csv-upload"
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none"
            >
              <Upload aria-hidden="true" className="h-3.5 w-3.5 text-slate-600" />
              <span>Pilih File .CSV</span>
              <input
                id="mp-csv-upload"
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleFileUpload}
                className="sr-only"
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
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            >
              <FileText aria-hidden="true" className="h-3.5 w-3.5 text-slate-600" />
              <span>Muat Contoh Data</span>
            </button>
          </div>

          <button
            type="button"
            aria-expanded={showFormatSpec}
            onClick={() => setShowFormatSpec((v) => !v)}
            className="cursor-pointer text-xs font-medium text-[#0F766E] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
          >
            {showFormatSpec ? "Tutup Spesifikasi Kolom" : "Spesifikasi 12 Kolom"}
          </button>
        </div>

        {showFormatSpec ? (
          <div
            data-sample="true"
            className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1"
          >
            <p className="font-semibold text-slate-900">
              Format Standar (12 kolom) atau Format Ringkas (5 kolom:{" "}
              <code>CEX | PAIR | SIDE | PNL | MARGIN</code>):
            </p>
            <p className="overflow-x-auto whitespace-nowrap font-mono text-[11px] text-slate-600">
              CEX | PAIR | SIDE | LEV | GROSS_PNL | FEE | MARGIN_TYPE | COVER_%
              | ENTRY | EXIT | TIME | NOTE
            </p>
          </div>
        ) : null}

        <div>
          <label
            htmlFor="mp-raw-textarea"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Input Baris Multi-Paste / Teks Tabel CEX
          </label>
          <textarea
            id="mp-raw-textarea"
            rows={5}
            value={rawText}
            onChange={(e) =>
              runParse(e.target.value, fallbackExchangeId, defaultMargin)
            }
            placeholder="weex | BTC/USDT | LONG | 20 | -35.00 | 0 | trial_fund | 100 | 95400 | 94100 | 2026-12-14 09:15 | Bonus 50u"
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          />
        </div>

        {/* Deduplicated Preview Table */}
        {rows.length > 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-sm bg-emerald-50 px-2 py-0.5 font-medium tabular-nums text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                  {stats.newCount} Baru
                </span>
                {stats.dupDbCount > 0 ? (
                  <span className="inline-flex items-center rounded-sm bg-amber-50 px-2 py-0.5 font-medium tabular-nums text-[#B45309] ring-1 ring-inset ring-amber-600/20">
                    {stats.dupDbCount} Duplikat DB (Dilewati)
                  </span>
                ) : null}
                {stats.dupBatchCount > 0 ? (
                  <span className="inline-flex items-center rounded-sm bg-red-50 px-2 py-0.5 font-medium tabular-nums text-red-700 ring-1 ring-inset ring-red-600/20">
                    {stats.dupBatchCount} Ganda di Paste (Dilewati)
                  </span>
                ) : null}
              </div>
              <span className="text-slate-600">
                Klik tag margin untuk mengganti skema per baris
              </span>
            </div>

            <div
              className="max-h-64 overflow-y-auto"
              role="region"
              aria-label="Preview baris multi-paste"
              tabIndex={0}
            >
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium text-slate-600">
                      Pilih
                    </th>
                    <th scope="col" className="px-3 py-2 text-left font-medium text-slate-600">
                      CEX
                    </th>
                    <th scope="col" className="px-3 py-2 text-left font-medium text-slate-600">
                      Kontrak
                    </th>
                    <th scope="col" className="px-3 py-2 text-left font-medium text-slate-600">
                      Margin
                    </th>
                    <th scope="col" className="px-3 py-2 text-left font-medium text-slate-600">
                      Status
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium text-slate-600">
                      Raw PnL
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium text-slate-600">
                      Real Cash
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {rows.map((r, idx) => {
                    const meta = MARGIN_SOURCE_META[r.marginSource];
                    const exPreset = getExchangePreset(r.exchangeId);
                    return (
                      <tr
                        key={r.tempId}
                        className={
                          !r.selected
                            ? "bg-slate-50/70 text-slate-400"
                            : "hover:bg-slate-50 transition-colors duration-150 motion-reduce:transition-none"
                        }
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Pilih baris ${r.exchangeName} ${r.symbol}`}
                            checked={r.selected}
                            onChange={() => toggleRowSelection(idx)}
                            className="cursor-pointer h-4 w-4 rounded border-slate-300 text-[#0F766E] focus:ring-[#0F766E]"
                          />
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap font-medium text-slate-800">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: exPreset.color }}
                              aria-hidden="true"
                            />
                            <span>{r.exchangeName}</span>
                            {!r.matchedAccountId ? (
                              <span className="rounded-sm bg-[#F0FDFA] px-1.5 py-0.5 text-[10px] font-semibold text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/20">
                                +Auto
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="font-semibold text-slate-900">
                            {r.symbol}
                          </span>{" "}
                          <span
                            className={`ml-1 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold uppercase ring-1 ring-inset ${
                              r.side === "long"
                                ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20"
                                : "bg-red-50 text-red-700 ring-red-600/20"
                            }`}
                          >
                            {r.side} {r.leverage}x
                          </span>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleRowMargin(idx)}
                            className={`cursor-pointer rounded-sm px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]`}
                          >
                            {meta.shortLabel} ↻
                          </button>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {r.dedupeStatus === "new" ? (
                            <span className="rounded-sm bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                              BARU
                            </span>
                          ) : (
                            <span
                              title={r.dedupeReason || ""}
                              className="rounded-sm bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-[#B45309] ring-1 ring-inset ring-amber-600/20"
                            >
                              {r.dedupeStatus === "duplicate_db"
                                ? "ADA DI DB"
                                : "GANDA PASTE"}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap text-right tabular-nums text-slate-600">
                          {r.rawNetPnl >= 0 ? "+" : "-"}$
                          {Math.abs(r.rawNetPnl).toFixed(2)}
                        </td>
                        <td
                          className={`px-3 py-2 whitespace-nowrap text-right font-semibold tabular-nums ${
                            r.realNetPnl > 0
                              ? "text-emerald-700"
                              : r.realNetPnl < 0
                                ? "text-red-700"
                                : "text-slate-700"
                          }`}
                        >
                          {r.realNetPnl >= 0 ? "+" : "-"}$
                          {Math.abs(r.realNetPnl).toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {pockets.length > 0 ? (
          <div className="flex flex-col gap-2 rounded-lg border border-[#0F766E]/25 bg-[#F0FDFA] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-xs text-slate-800">
              <Target
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-[#0F766E]"
              />
              <div>
                <p className="font-semibold text-slate-900">
                  Masuk ke Kantong Target
                </p>
                {stats.selectedCount > 0 ? (
                  <p className="text-[11px] tabular-nums text-slate-600">
                    Estimasi dampak{" "}
                    <strong
                      className={
                        stats.selectedRealPnlSum >= 0
                          ? "text-emerald-700"
                          : "text-red-700"
                      }
                    >
                      {stats.selectedRealPnlSum >= 0 ? "+" : "-"}$
                      {Math.abs(stats.selectedRealPnlSum).toFixed(2)}
                    </strong>{" "}
                    ke kantong tujuan
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600">
                    Pilih baris di atas untuk langsung mengisi kantong ini
                  </p>
                )}
              </div>
            </div>

            <select
              aria-label="Pilih kantong target tujuan"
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
        ) : (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            Tip: Buat <strong className="text-slate-800">Kantong Target</strong>{" "}
            di tab <strong className="text-slate-800">Kantong &amp; Trading</strong>{" "}
            agar profit dari multi-paste otomatis tertampung ke tujuanmu.
          </div>
        )}

        {error ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
          >
            {error}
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
            type="button"
            disabled={loading || stats.selectedCount === 0}
            onClick={handleImport}
            className="cursor-pointer inline-flex items-center gap-2 rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-40 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            {loading ? (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
              />
            ) : null}
            <span>Simpan {stats.selectedCount} Trade Unik</span>
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
