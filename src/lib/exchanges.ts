export interface ExchangePreset {
  id: string;
  name: string;
  shortCode: string;
  color: string;
  ccxtId: string | null;
  hasNativeSync: boolean;
  needsPassphrase: boolean;
  apiGuide: string;
}

export const EXCHANGE_PRESETS: ExchangePreset[] = [
  {
    id: "bybit",
    name: "Bybit",
    shortCode: "BYB",
    color: "#f7a600",
    ccxtId: "bybit",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "Bybit Unified Trading Read-Only API (Positions & Orders)",
  },
  {
    id: "binance",
    name: "Binance",
    shortCode: "BIN",
    color: "#f3ba2f",
    ccxtId: "binanceusdm",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "Binance Read-Only API (USD-M Futures / Spot Reading)",
  },
  {
    id: "gateio",
    name: "Gate.io",
    shortCode: "GAT",
    color: "#2354e6",
    ccxtId: "gateio",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "Gate.io APIv4 Read-Only (Perpetual Futures & Spot Read)",
  },
  {
    id: "weex",
    name: "WEEX",
    shortCode: "WEX",
    color: "#00d4aa",
    ccxtId: null,
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "WEEX Contract Read-Only API (API Key + Secret + Passphrase)",
  },
  {
    id: "bitget",
    name: "Bitget",
    shortCode: "BGT",
    color: "#00f0ff",
    ccxtId: "bitget",
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "Bitget Read-Only API (membutuhkan Passphrase)",
  },
  {
    id: "mexc",
    name: "MEXC",
    shortCode: "MXC",
    color: "#1972e2",
    ccxtId: "mexc",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "MEXC Read-Only API atau Export CSV Futures",
  },
  {
    id: "okx",
    name: "OKX",
    shortCode: "OKX",
    color: "#a3e635",
    ccxtId: "okx",
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "OKX V5 Read-Only API (membutuhkan Passphrase)",
  },
  {
    id: "bingx",
    name: "BingX",
    shortCode: "BGX",
    color: "#3b82f6",
    ccxtId: "bingx",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "BingX Perpetual Swap Read-Only API",
  },
  {
    id: "bitunix",
    name: "Bitunix",
    shortCode: "BTU",
    color: "#eab308",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "Gunakan Quick Input atau Import CSV History Bitunix",
  },
  {
    id: "zoomex",
    name: "Zoomex",
    shortCode: "ZMX",
    color: "#22c55e",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "Gunakan Quick Input atau Import CSV History Zoomex",
  },
  {
    id: "kucoin",
    name: "KuCoin",
    shortCode: "KUC",
    color: "#24ae8f",
    ccxtId: "kucoinfutures",
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "KuCoin Futures Read-Only API (membutuhkan Passphrase)",
  },
  {
    id: "htx",
    name: "HTX",
    shortCode: "HTX",
    color: "#0ea5e9",
    ccxtId: "htx",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "HTX Linear Swap Read-Only API",
  },
  {
    id: "pionex",
    name: "Pionex",
    shortCode: "PIO",
    color: "#f97316",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "Gunakan Quick Input atau Import CSV",
  },
  {
    id: "custom",
    name: "Custom CEX",
    shortCode: "CEX",
    color: "#a855f7",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "CEX lainnya (Quick Input & Import CSV Universal)",
  },
];

const PRESET_MAP = new Map(EXCHANGE_PRESETS.map((p) => [p.id, p]));

export function getExchangePreset(id: string): ExchangePreset {
  return (
    PRESET_MAP.get(id.toLowerCase()) ?? {
      id,
      name: id.toUpperCase(),
      shortCode: id.slice(0, 3).toUpperCase(),
      color: "#a855f7",
      ccxtId: null,
      hasNativeSync: false,
      needsPassphrase: false,
      apiGuide: "Quick Input & Import CSV Universal",
    }
  );
}

export const MARGIN_SOURCE_META: Record<
  string,
  { label: string; shortLabel: string; badgeClass: string; description: string }
> = {
  real: {
    label: "Real Money (100%)",
    shortLabel: "Real Cash",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    description: "Saldo asli pribadi. Profit & loss 100% memengaruhi dompet asli.",
  },
  trial_fund: {
    label: "Trial Fund / Bonus Voucher",
    shortLabel: "Trial Fund",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    description:
      "100% modal voucher. Jika loss, saldo uang asli kehilangan $0. Jika profit, keuntungan cair jadi uang asli.",
  },
  loss_rebate: {
    label: "Loss Deduction Voucher (%)",
    shortLabel: "Loss Cover",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
    description:
      "Voucher menanggung persentase loss tertentu (misal 50% loss cover hingga batas nominal voucher).",
  },
  fee_rebate: {
    label: "Fee Rebate Voucher",
    shortLabel: "Fee Voucher",
    badgeClass: "bg-teal-500/15 text-teal-300 border-teal-500/30",
    description:
      "Voucher memotong trading/funding fee, sementara PnL harga tetap memakai uang asli.",
  },
  mixed: {
    label: "Mixed (Uang Asli + Voucher)",
    shortLabel: "Mixed Margin",
    badgeClass: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30",
    description:
      "Gabungan margin uang asli + bonus voucher dalam satu posisi (proporsi potongan loss sesuai aturan CEX).",
  },
};

export const COMMON_SETUP_TAGS = [
  "Bonus Flip",
  "Breakout",
  "Trend Follow",
  "Scalp",
  "Mean Reversion",
  "Funding / Rebate",
  "News / Event",
  "Support / Resistance",
];
