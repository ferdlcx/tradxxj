"use client";

import { useState } from "react";
import type { CexAccount, VoucherType } from "@/lib/types";
import { X, Loader2 } from "lucide-react";

interface VoucherModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  accounts: CexAccount[];
  defaultAccountId?: string;
}

export function VoucherModal({
  open,
  onClose,
  onSaved,
  accounts,
  defaultAccountId,
}: VoucherModalProps) {
  const [accountId, setAccountId] = useState(
    defaultAccountId && defaultAccountId !== "all"
      ? defaultAccountId
      : accounts[0]?.id ?? ""
  );
  const [title, setTitle] = useState("");
  const [voucherType, setVoucherType] = useState<VoucherType>("trial_fund");
  const [amount, setAmount] = useState("50");
  const [coveragePct, setCoveragePct] = useState("100");
  const [expiresAt, setExpiresAt] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const activeAccountId = accountId || accounts[0]?.id || "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAccountId) {
      setError("Tambahkan akun CEX terlebih dahulu.");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/vouchers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountId: activeAccountId,
          title: title.trim() || "Futures Trial Bonus",
          voucherType,
          amount: Number(amount) || 0,
          coveragePct:
            voucherType === "trial_fund" ? 100 : Number(coveragePct) || 50,
          profitWithdrawable: voucherType !== "locked_bonus",
          expiresAt: expiresAt || null,
          notes: notes.trim() || null,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan voucher");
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
      <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Tambah Voucher / Bonus CEX
            </h2>
            <p className="text-xs text-slate-400">
              Pantau sisa kuota bonus &amp; pengingat sebelum hangus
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Akun CEX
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
              Nama / Event Voucher
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: WEEX Futures Pro 50 USDT / Bybit Loss Cover"
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Jenis Voucher
              </label>
              <select
                value={voucherType}
                onChange={(e) => {
                  const vt = e.target.value as VoucherType;
                  setVoucherType(vt);
                  if (vt === "trial_fund") setCoveragePct("100");
                  else if (vt === "loss_rebate") setCoveragePct("50");
                }}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                <option value="trial_fund">Trial Fund (Loss 0%, Profit Cair)</option>
                <option value="loss_rebate">Loss Deduction (% Cover)</option>
                <option value="fee_rebate">Fee Rebate Voucher</option>
                <option value="locked_bonus">Locked Bonus (Non-WD)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Nominal (USDT)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Persentase Cover (%)
              </label>
              <input
                type="number"
                min="1"
                max="100"
                value={coveragePct}
                onChange={(e) => setCoveragePct(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-sm text-white font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Tanggal Expired (Opsional)
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Catatan Syarat (Max Lev / Min Volume)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Misal: Max lev 20x, min volume 10,000 USDT"
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-white"
            />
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
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>Simpan Voucher</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
