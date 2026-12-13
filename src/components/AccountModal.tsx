"use client";

import { useState } from "react";
import { EXCHANGE_PRESETS, getExchangePreset } from "@/lib/exchanges";
import type { CexAccount, MarginSource, MarketType } from "@/lib/types";
import { X, KeyRound, ShieldAlert, Loader2 } from "lucide-react";

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editAccount?: CexAccount | null;
}

export function AccountModal({
  open,
  onClose,
  onSaved,
  editAccount,
}: AccountModalProps) {
  const [exchangeId, setExchangeId] = useState(
    editAccount?.exchange_id ?? "bybit"
  );
  const [customExchangeName, setCustomExchangeName] = useState(
    editAccount?.exchange_id === "custom" ? editAccount.exchange_name : ""
  );
  const [accountLabel, setAccountLabel] = useState(
    editAccount?.account_label ?? ""
  );
  const [realBalanceInitial, setRealBalanceInitial] = useState(
    editAccount ? String(editAccount.real_balance_initial) : "0"
  );
  const [voucherBalanceInitial, setVoucherBalanceInitial] = useState(
    editAccount ? String(editAccount.voucher_balance_initial) : "0"
  );
  const [defaultMarginSource, setDefaultMarginSource] = useState<MarginSource>(
    editAccount?.default_margin_source ?? "real"
  );
  const [defaultMarketType, setDefaultMarketType] = useState<MarketType>(
    editAccount?.default_market_type ?? "swap"
  );
  const [showApiFields, setShowApiFields] = useState(
    Boolean(editAccount?.api_key_hint)
  );
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const preset = getExchangePreset(exchangeId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const exchangeName =
        exchangeId === "custom"
          ? customExchangeName.trim() || "Custom CEX"
          : preset.name;

      const label =
        accountLabel.trim() ||
        (defaultMarginSource === "trial_fund"
          ? `${exchangeName} Bonus`
          : `${exchangeName} Main`);

      const method = editAccount ? "PATCH" : "POST";
      const res = await fetch("/api/accounts", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editAccount?.id,
          exchangeId,
          exchangeName,
          accountLabel: label,
          color: preset.color,
          realBalanceInitial: Number(realBalanceInitial) || 0,
          voucherBalanceInitial: Number(voucherBalanceInitial) || 0,
          defaultMarginSource,
          defaultMarketType,
          apiKey: apiKey.trim() || undefined,
          apiSecret: apiSecret.trim() || undefined,
          passphrase: passphrase.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan akun CEX");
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
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white">
              {editAccount ? "Edit Akun CEX" : "Tambah Akun CEX Baru"}
            </h2>
            <p className="text-xs text-slate-400">
              Bisa tambah banyak akun per CEX (misal akun utama vs akun hunting bonus)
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
          {!editAccount ? (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-2">
                Pilih Exchange (CEX)
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {EXCHANGE_PRESETS.map((ex) => {
                  const selected = exchangeId === ex.id;
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => setExchangeId(ex.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-medium transition cursor-pointer ${
                        selected
                          ? "border-emerald-500 bg-emerald-500/15 text-white"
                          : "border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: ex.color }}
                      />
                      <span className="truncate">{ex.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {exchangeId === "custom" ? (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Nama CEX Custom
              </label>
              <input
                type="text"
                required
                value={customExchangeName}
                onChange={(e) => setCustomExchangeName(e.target.value)}
                placeholder="Contoh: Tapbit, CoinW, LBank..."
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Label Akun
              </label>
              <input
                type="text"
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                placeholder={`${preset.name} Main / Bonus #1`}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Default Sumber Margin
              </label>
              <select
                value={defaultMarginSource}
                onChange={(e) =>
                  setDefaultMarginSource(e.target.value as MarginSource)
                }
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="real">Real Money (Uang Asli)</option>
                <option value="trial_fund">Trial Fund (100% Voucher)</option>
                <option value="loss_rebate">Loss Deduction Voucher (%)</option>
                <option value="fee_rebate">Fee Rebate Voucher</option>
                <option value="mixed">Mixed (Uang Asli + Voucher)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Modal Uang Asli Awal (USDT)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={realBalanceInitial}
                onChange={(e) => setRealBalanceInitial(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Saldo Voucher Awal (USDT)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={voucherBalanceInitial}
                onChange={(e) => setVoucherBalanceInitial(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
          </div>

          {/* Optional Read-Only API Sync Section */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <button
              type="button"
              onClick={() => setShowApiFields((v) => !v)}
              className="w-full flex items-center justify-between text-left text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-400" />
                <span>
                  Opsional: Koneksi Read-Only API{" "}
                  {editAccount?.api_key_hint
                    ? `(Terhubung: ${editAccount.api_key_hint})`
                    : ""}
                </span>
              </span>
              <span className="text-emerald-400">
                {showApiFields ? "Tutup" : "Atur API"}
              </span>
            </button>

            {showApiFields ? (
              <div className="mt-3 space-y-2.5 pt-3 border-t border-slate-800/80">
                <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/20 p-2 text-[11px] text-amber-200">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    Wajib gunakan <strong>Read-Only API Key</strong> (tanpa izin
                    Trade/Withdraw). Secret dienkripsi AES-256-GCM di server.{" "}
                    {preset.apiGuide}
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Tipe Market Default
                  </label>
                  <select
                    value={defaultMarketType}
                    onChange={(e) =>
                      setDefaultMarketType(e.target.value as MarketType)
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="swap">USDT Perpetual / Futures (Swap)</option>
                    <option value="spot">Spot Market</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    API Key
                  </label>
                  <input
                    type="text"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      editAccount?.api_key_hint || "Masukkan Read-Only API Key"
                    }
                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    API Secret
                  </label>
                  <input
                    type="password"
                    value={apiSecret}
                    onChange={(e) => setApiSecret(e.target.value)}
                    placeholder="Masukkan API Secret"
                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white font-mono"
                  />
                </div>

                {preset.needsPassphrase ? (
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      API Passphrase ({preset.name})
                    </label>
                    <input
                      type="password"
                      value={passphrase}
                      onChange={(e) => setPassphrase(e.target.value)}
                      placeholder="Passphrase API"
                      className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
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
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>{editAccount ? "Simpan Perubahan" : "Tambah Akun CEX"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
