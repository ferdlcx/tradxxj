"use client";

import { useState } from "react";
import { EXCHANGE_PRESETS, getExchangePreset } from "@/lib/exchanges";
import type { CexAccount, MarginSource, MarketType } from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
import { KeyRound, Loader2 } from "lucide-react";

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editAccount?: CexAccount | null;
}

const INPUT_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1";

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
    <ModalDialog
      open={open}
      onClose={onClose}
      title={editAccount ? "Edit Sumber Akun CEX" : "Tambah Sumber Akun CEX"}
      subtitle="Pisahkan akun modal pribadi dari akun hunting bonus voucher."
      maxWidthClass="max-w-lg"
    >
      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        {!editAccount ? (
          <fieldset>
            <legend className="block text-xs font-medium text-slate-700 mb-2">
              Pilih Exchange (CEX)
            </legend>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {EXCHANGE_PRESETS.map((ex) => {
                const selected = exchangeId === ex.id;
                return (
                  <button
                    key={ex.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setExchangeId(ex.id)}
                    className={`cursor-pointer flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1 ${
                      selected
                        ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: ex.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{ex.name}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
        ) : null}

        {exchangeId === "custom" ? (
          <div>
            <label
              htmlFor="acc-custom-name"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nama CEX Custom
            </label>
            <input
              id="acc-custom-name"
              type="text"
              required
              value={customExchangeName}
              onChange={(e) => setCustomExchangeName(e.target.value)}
              placeholder="Contoh: Tapbit, CoinW, LBank"
              className={INPUT_CLASS}
            />
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="acc-label"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Label Akun
            </label>
            <input
              id="acc-label"
              type="text"
              value={accountLabel}
              onChange={(e) => setAccountLabel(e.target.value)}
              placeholder={`${preset.name} Main / Bonus #1`}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="acc-default-margin"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Default Sumber Margin
            </label>
            <select
              id="acc-default-margin"
              value={defaultMarginSource}
              onChange={(e) =>
                setDefaultMarginSource(e.target.value as MarginSource)
              }
              className={INPUT_CLASS}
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
            <label
              htmlFor="acc-real-bal"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Modal Uang Asli Awal (USDT)
            </label>
            <input
              id="acc-real-bal"
              type="number"
              step="any"
              min="0"
              value={realBalanceInitial}
              onChange={(e) => setRealBalanceInitial(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
          <div>
            <label
              htmlFor="acc-voucher-bal"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Saldo Voucher Awal (USDT)
            </label>
            <input
              id="acc-voucher-bal"
              type="number"
              step="any"
              min="0"
              value={voucherBalanceInitial}
              onChange={(e) => setVoucherBalanceInitial(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        {/* Optional Read-Only API Sync Section */}
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
          <button
            type="button"
            aria-expanded={showApiFields}
            onClick={() => setShowApiFields((v) => !v)}
            className="cursor-pointer flex w-full items-center justify-between text-left text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] rounded-sm"
          >
            <span className="inline-flex items-center gap-2">
              <KeyRound
                aria-hidden="true"
                className="h-4 w-4 text-[#0F766E]"
              />
              <span>
                Koneksi Read-Only API (Opsional){" "}
                {editAccount?.api_key_hint
                  ? `• ${editAccount.api_key_hint}`
                  : ""}
              </span>
            </span>
            <span className="text-[#0F766E] font-semibold">
              {showApiFields ? "Tutup" : "Konfigurasi"}
            </span>
          </button>

          {showApiFields ? (
            <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
              <p className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-[#B45309]">
                Gunakan hanya <strong>Read-Only API Key</strong> (tanpa izin
                Trade/Withdraw). Kredensial dienkripsi AES-256-GCM di server.{" "}
                {preset.apiGuide}
              </p>

              <div>
                <label
                  htmlFor="acc-market-type"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tipe Market Default
                </label>
                <select
                  id="acc-market-type"
                  value={defaultMarketType}
                  onChange={(e) =>
                    setDefaultMarketType(e.target.value as MarketType)
                  }
                  className={INPUT_CLASS}
                >
                  <option value="swap">USDT Perpetual / Futures (Swap)</option>
                  <option value="spot">Spot Market</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="acc-api-key"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  API Key
                </label>
                <input
                  id="acc-api-key"
                  type="text"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    editAccount?.api_key_hint || "Tempel Read-Only API Key"
                  }
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor="acc-api-secret"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  API Secret
                </label>
                <input
                  id="acc-api-secret"
                  type="password"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  placeholder="Tempel API Secret"
                  className={INPUT_CLASS}
                />
              </div>

              {preset.needsPassphrase ? (
                <div>
                  <label
                    htmlFor="acc-api-passphrase"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    API Passphrase ({preset.name})
                  </label>
                  <input
                    id="acc-api-passphrase"
                    type="password"
                    value={passphrase}
                    onChange={(e) => setPassphrase(e.target.value)}
                    placeholder="Passphrase API"
                    className={INPUT_CLASS}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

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
            disabled={loading}
            className="cursor-pointer inline-flex items-center gap-2 rounded-md bg-[#0F766E] px-4 py-2 text-xs font-medium text-white hover:bg-[#115E59] disabled:opacity-50 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            {loading ? (
              <Loader2
                aria-hidden="true"
                className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
              />
            ) : null}
            <span>{editAccount ? "Simpan Perubahan" : "Simpan Akun CEX"}</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
