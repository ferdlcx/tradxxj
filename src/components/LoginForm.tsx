"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  TrendingUp,
  Ticket,
  Layers,
  ShieldCheck,
  Loader2,
  Delete,
  ArrowRight,
} from "lucide-react";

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
        setErrorMsg(json.error || "Private Key tidak valid.");
        setAccessKey("");
      } else {
        router.replace("/");
        router.refresh();
      }
    } catch {
      setErrorMsg("Gagal menghubungi server.");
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
    const next = `${accessKey}${digit}`;
    setAccessKey(next);
  }

  function handleBackspace() {
    if (loading) return;
    setAccessKey((prev) => prev.slice(0, -1));
  }

  return (
    <div className="min-h-screen bg-[#070b12] text-slate-100 flex flex-col justify-center px-4 py-8">
      <div className="mx-auto w-full max-w-sm">
        <div className="flex items-center justify-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <TrendingUp className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">
              TradxxJ Vault
            </h1>
            <p className="text-xs text-slate-400">
              Private Multi-CEX &amp; Voucher Journal
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800/90 bg-slate-900/75 backdrop-blur-xl p-5 shadow-2xl">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-emerald-300 mb-4">
            <KeyRound className="w-4 h-4 text-emerald-400" />
            <span>Masukkan Private Key Akses</span>
          </div>

          {errorMsg ? (
            <div className="mb-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-300">
              {errorMsg}
            </div>
          ) : null}

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              required
              value={accessKey}
              onChange={(e) => {
                setErrorMsg(null);
                setAccessKey(e.target.value);
              }}
              placeholder="••••"
              className="w-full text-center tracking-[0.45em] text-xl font-mono rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-white placeholder-slate-600 focus:border-emerald-500 focus:outline-none"
            />

            {/* Quick Thumb Keypad (great for mobile PWA & fast click) */}
            <div className="grid grid-cols-3 gap-2 select-none">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleDigitPress(d)}
                  className="py-3 rounded-xl border border-slate-800/90 bg-slate-950/80 hover:bg-slate-800 active:scale-[0.98] text-base font-mono font-semibold text-slate-100 transition cursor-pointer"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={handleBackspace}
                title="Hapus"
                className="py-3 rounded-xl border border-slate-800/90 bg-slate-950/60 hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-white transition cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => handleDigitPress("0")}
                className="py-3 rounded-xl border border-slate-800/90 bg-slate-950/80 hover:bg-slate-800 active:scale-[0.98] text-base font-mono font-semibold text-slate-100 transition cursor-pointer"
              >
                0
              </button>
              <button
                type="submit"
                disabled={loading || !accessKey.trim()}
                className="py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold flex items-center justify-center transition cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ArrowRight className="w-5 h-5" />
                )}
              </button>
            </div>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-800/80 grid grid-cols-3 gap-2 text-[10px] text-slate-400">
            <div className="flex flex-col items-center text-center gap-1 p-1.5 rounded-xl bg-slate-950/50">
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span>Multi-CEX</span>
            </div>
            <div className="flex flex-col items-center text-center gap-1 p-1.5 rounded-xl bg-slate-950/50">
              <Ticket className="w-3.5 h-3.5 text-amber-400" />
              <span>Voucher PnL</span>
            </div>
            <div className="flex flex-col items-center text-center gap-1 p-1.5 rounded-xl bg-slate-950/50">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>Anti-Duplikat</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
