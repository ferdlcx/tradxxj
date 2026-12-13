"use client";

import { useState } from "react";
import {
  parseUniversalCexCsv,
  type ParsedCsvTrade,
} from "@/lib/csv-parser";
import { calculateDualPnl } from "@/lib/pnl";
import { MARGIN_SOURCE_META } from "@/lib/exchanges";
import type { CexAccount, MarginSource } from "@/lib/types";
import { X, Upload, FileSpreadsheet, Loader2 } from "lucide-react";

const SAMPLE_CSV = `Symbol,Position Side,Entry Price,Exit Price,Closed P&L,Trading Fee,Trade Time(UTC),Remark
BTCUSDT,Long,94200,95850,66.00,1.20,2026-12-10 09:15:00,Real Margin
ETHUSDT,Short,3520,3610,-45.00,0.85,2026-12-11 14:30:00,Trial Fund Voucher
SOLUSDT,Long,218.5,231.0,87.50,0.95,2026-12-12 19:45:00,Trial Fund Bonus`;

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
  accounts: CexAccount[];
  defaultAccountId?: string;
}

export function CsvImportModal({
  open,
  onClose,
  onImported,
  accounts,
  defaultAccountId,
}: CsvImportModalProps) {
  const initialAcc =
    accounts.find((a) => a.id === defaultAccountId) ?? accounts[0] ?? null;

  const [accountId, setAccountId] = useState(initialAcc?.id ?? "");
  const [defaultMargin, setDefaultMargin] = useState<MarginSource>(
    initialAcc?.default_margin_source ?? "real"
  );
  const [csvText, setCsvText] = useState("");
  const [rows, setRows] = useState<ParsedCsvTrade[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const activeAccountId = accountId || accounts[0]?.id || "";

  function runParse(text: string, margin: MarginSource) {
    setCsvText(text);
    const parsed = parseUniversalCexCsv(text, margin);
    setRows(parsed);
  }

  function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || "");
      runParse(content, defaultMargin);
    };
    reader.readAsText(file);
  }

  function toggleRowMargin(idx: number) {
    const order: MarginSource[] = [
      "real",
      "trial_fund",
      "loss_rebate",
      "fee_rebate",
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
    if (!activeAccountId) {
      setError("Pilih akun CEX terlebih dahulu.");
      return;
    }
    if (rows.length === 0) {
      setError("Tidak ada baris trade valid untuk di-import.");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: activeAccountId,
          trades: rows,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal mengimpor CSV");
      }
      onImported();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Import CSV Multi-CEX (Bybit, Binance, Gate.io, WEEX, dll.)
            </h2>
            <p className="text-xs text-slate-400">
              Kamu bisa klik badge tipe margin per baris sebelum menyimpan!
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

        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Akun CEX Tujuan
              </label>
              <select
                value={activeAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.exchange_name} — {a.account_label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Default Margin untuk File Ini
              </label>
              <select
                value={defaultMargin}
                onChange={(e) => {
                  const next = e.target.value as MarginSource;
                  setDefaultMargin(next);
                  if (csvText) runParse(csvText, next);
                }}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="real">Real Money (100%)</option>
                <option value="trial_fund">Trial Fund / Bonus Voucher</option>
                <option value="loss_rebate">Loss Cover Voucher (50%)</option>
                <option value="fee_rebate">Fee Rebate Voucher</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs font-semibold cursor-pointer hover:bg-emerald-500/20">
              <Upload className="w-4 h-4" />
              <span>Pilih File .CSV</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={() => runParse(SAMPLE_CSV, defaultMargin)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
              <span>Muat Contoh CSV</span>
            </button>
          </div>

          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => runParse(e.target.value, defaultMargin)}
            placeholder="Atau paste isi CSV Closed PnL / Trade History langsung di sini..."
            className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-200"
          />

          {rows.length > 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
              <div className="px-3 py-2 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between text-xs">
                <span className="font-semibold text-white">
                  Preview ({rows.length} trade terdeteksi)
                </span>
                <span className="text-slate-400 text-[11px]">
                  Klik badge margin untuk ubah per baris
                </span>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-slate-800/70">
                {rows.map((r, idx) => {
                  const meta = MARGIN_SOURCE_META[r.marginSource];
                  return (
                    <div
                      key={r.tempId}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold text-[10px] uppercase ${
                            r.side === "long"
                              ? "bg-emerald-500/15 text-emerald-400"
                              : "bg-rose-500/15 text-rose-400"
                          }`}
                        >
                          {r.side}
                        </span>
                        <span className="font-mono font-semibold text-white truncate">
                          {r.symbol}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleRowMargin(idx)}
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer ${meta.badgeClass}`}
                        >
                          {meta.shortLabel}
                        </button>
                      </div>

                      <div className="flex items-center gap-3 font-mono shrink-0">
                        <span className="text-slate-400 text-[11px]">
                          Raw: {r.rawNetPnl >= 0 ? "+" : ""}$
                          {r.rawNetPnl.toFixed(2)}
                        </span>
                        <span
                          className={`font-bold ${
                            r.realNetPnl >= 0
                              ? "text-emerald-400"
                              : "text-rose-400"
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
              disabled={loading || rows.length === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 text-xs font-bold transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Simpan {rows.length} Trade</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
