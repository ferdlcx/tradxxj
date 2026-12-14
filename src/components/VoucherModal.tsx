"use client";

import { useState } from "react";
import type { CexAccount, VoucherType } from "@/lib/types";
import { ModalDialog } from "./ModalDialog";
import { Loader2 } from "lucide-react";

interface VoucherModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  accounts: CexAccount[];
  defaultAccountId?: string;
}

const INPUT_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1";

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
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Catat Voucher / Bonus CEX"
      subtitle="Pantau sisa kuota trial fund atau loss deduction sebelum kedaluwarsa."
      maxWidthClass="max-w-md"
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
        <div>
          <label
            htmlFor="vch-account"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Akun CEX
          </label>
          <select
            id="vch-account"
            value={activeAccountId}
            onChange={(e) => setAccountId(e.target.value)}
            className={INPUT_CLASS}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.exchange_name} — {a.account_label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="vch-title"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Nama / Event Voucher
          </label>
          <input
            id="vch-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: WEEX Futures Bonus 50 USDT"
            className={INPUT_CLASS}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="vch-type"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Jenis Skema
            </label>
            <select
              id="vch-type"
              value={voucherType}
              onChange={(e) => {
                const vt = e.target.value as VoucherType;
                setVoucherType(vt);
                if (vt === "trial_fund") setCoveragePct("100");
                else if (vt === "loss_rebate") setCoveragePct("50");
              }}
              className={INPUT_CLASS}
            >
              <option value="trial_fund">Trial Fund (Loss $0)</option>
              <option value="loss_rebate">Loss Deduction (%)</option>
              <option value="fee_rebate">Fee Rebate Voucher</option>
              <option value="locked_bonus">Locked Bonus (Non-WD)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="vch-amount"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Nominal Kuota (USDT)
            </label>
            <input
              id="vch-amount"
              type="number"
              step="any"
              min="0"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="vch-cov"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Persentase Cover (%)
            </label>
            <input
              id="vch-cov"
              type="number"
              min="1"
              max="100"
              value={coveragePct}
              onChange={(e) => setCoveragePct(e.target.value)}
              className={`${INPUT_CLASS} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="vch-exp"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Tanggal Kedaluwarsa
            </label>
            <input
              id="vch-exp"
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="vch-notes"
            className="block text-xs font-medium text-slate-700 mb-1"
          >
            Catatan Syarat (Max Lev / Min Turnover)
          </label>
          <input
            id="vch-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Misal: Max lev 20x, min volume 10,000 USDT"
            className={INPUT_CLASS}
          />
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
            <span>Simpan Voucher</span>
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
