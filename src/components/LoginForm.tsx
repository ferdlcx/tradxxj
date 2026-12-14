"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Delete, ArrowRight, Loader2 } from "lucide-react";

export function LoginForm() {
  const router = useRouter();
  const [accessKey, setAccessKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function submitKey(keyToSubmit: string) {
    const trimmed = keyToSubmit.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/auth/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessKey: trimmed }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || "Private Key tidak cocok.");
        setAccessKey("");
      } else {
        router.replace("/");
        router.refresh();
      }
    } catch {
      setErrorMsg("Koneksi ke server gagal. Coba ulangi.");
    } finally {
      setLoading(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitKey(accessKey);
  }

  function handleDigitPress(digit: string) {
    if (loading) return;
    setErrorMsg(null);
    setAccessKey((prev) => `${prev}${digit}`);
  }

  function handleBackspace() {
    if (loading) return;
    setAccessKey((prev) => prev.slice(0, -1));
  }

  return (
    <div className="min-h-dvh flex flex-col bg-[#F8FAFC] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0F766E] font-display text-xs font-bold text-white"
              aria-hidden="true"
            >
              TX
            </span>
            <span className="font-display text-base font-semibold tracking-tight text-slate-900">
              TradxxJ
            </span>
          </div>
          <span className="text-xs font-medium text-slate-600">
            Private Ledger Vault
          </span>
        </div>
      </header>

      <main className="flex flex-1 items-center px-4 py-12 sm:px-6">
        <div className="mx-auto grid w-full max-w-4xl gap-10 md:grid-cols-[1.15fr_0.85fr] md:items-start">
          {/* Left editorial context — asymmetric 2-column split */}
          <section className="max-w-xl pt-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F766E]">
              Multi-CEX &amp; Voucher Accounting
            </p>
            <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              Rekonsiliasi PnL uang asli terpisah dari saldo trial fund.
            </h1>
            <p className="mt-3 max-w-prose text-sm leading-relaxed text-slate-600">
              Buku besar pribadi untuk memantau eksekusi lintas exchange (Bybit,
              Binance, Gate.io, WEEX, Bitget, dan sumber lainnya) tanpa merusak
              perhitungan drawdown modal pribadi saat menggunakan voucher bonus.
            </p>

            <dl className="mt-8 grid grid-cols-2 gap-6 border-t border-slate-200 pt-6 text-xs">
              <div>
                <dt className="font-medium text-slate-900">
                  Dual-Ledger Engine
                </dt>
                <dd className="mt-1 text-slate-600">
                  Memisahkan Real Wallet Cashflow dari Pure Strategy Skill pada
                  setiap penutupan posisi.
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-900">
                  Anti-Redundant Import
                </dt>
                <dd className="mt-1 text-slate-600">
                  Mendukung ekstraksi multi-paste dari AI, tabel histori CEX,
                  maupun sinkronisasi API Read-Only.
                </dd>
              </div>
            </dl>
          </section>

          {/* Right compact keypad card */}
          <section
            aria-label="Autentikasi Private Key"
            className="rounded-lg border border-slate-200 bg-white p-6"
          >
            <h2 className="font-display text-base font-semibold text-slate-900">
              Buka Buku Besar
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Masukkan kode akses pribadi untuk membuka sesi terenkripsi.
            </p>

            {errorMsg ? (
              <div
                role="alert"
                className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700"
              >
                {errorMsg}
              </div>
            ) : null}

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="vault-access-key"
                  className="block text-xs font-medium text-slate-700"
                >
                  Private Key
                </label>
                <input
                  id="vault-access-key"
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  required
                  aria-invalid={Boolean(errorMsg)}
                  value={accessKey}
                  onChange={(e) => {
                    setErrorMsg(null);
                    setAccessKey(e.target.value);
                  }}
                  placeholder="••••"
                  className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2.5 text-center text-lg font-semibold tracking-[0.4em] tabular-nums text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
                />
              </div>

              <div
                className="grid grid-cols-3 gap-2 select-none"
                role="group"
                aria-label="Keypad numerik"
              >
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleDigitPress(d)}
                    className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 py-2.5 text-sm font-semibold tabular-nums text-slate-900 hover:border-slate-300 hover:bg-slate-100 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleBackspace}
                  aria-label="Hapus satu digit"
                  className="cursor-pointer flex items-center justify-center rounded-md border border-slate-200 bg-slate-50 py-2.5 text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1"
                >
                  <Delete aria-hidden="true" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDigitPress("0")}
                  className="cursor-pointer rounded-md border border-slate-200 bg-slate-50 py-2.5 text-sm font-semibold tabular-nums text-slate-900 hover:border-slate-300 hover:bg-slate-100 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1"
                >
                  0
                </button>
                <button
                  type="submit"
                  disabled={loading || !accessKey.trim()}
                  aria-label="Buka sesi jurnal"
                  className="cursor-pointer flex items-center justify-center rounded-md bg-[#0F766E] py-2.5 text-white hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-40 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-1"
                >
                  {loading ? (
                    <Loader2
                      aria-hidden="true"
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    />
                  ) : (
                    <ArrowRight aria-hidden="true" className="h-4 w-4" />
                  )}
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 text-xs text-slate-600 sm:px-6">
          <span>TradxxJ Personal Trading Ledger</span>
          <span>PostgreSQL RLS • AES-256-GCM Read-Only Sync</span>
        </div>
      </footer>
    </div>
  );
}
