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
    color: "#B45309",
    ccxtId: "bybit",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "Bybit Unified Trading Read-Only API (Positions & Orders)",
  },
  {
    id: "binance",
    name: "Binance",
    shortCode: "BIN",
    color: "#CA8A04",
    ccxtId: "binanceusdm",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "Binance Read-Only API (USD-M Futures / Spot Reading)",
  },
  {
    id: "gateio",
    name: "Gate.io",
    shortCode: "GAT",
    color: "#0369A1",
    ccxtId: "gateio",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "Gate.io APIv4 Read-Only (Perpetual Futures & Spot Read)",
  },
  {
    id: "weex",
    name: "WEEX",
    shortCode: "WEX",
    color: "#0F766E",
    ccxtId: null,
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "WEEX Contract Read-Only API (API Key + Secret + Passphrase)",
  },
  {
    id: "bitget",
    name: "Bitget",
    shortCode: "BGT",
    color: "#0E7490",
    ccxtId: "bitget",
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "Bitget Read-Only API (membutuhkan Passphrase)",
  },
  {
    id: "mexc",
    name: "MEXC",
    shortCode: "MXC",
    color: "#1D4ED8",
    ccxtId: "mexc",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "MEXC Read-Only API atau Export CSV Futures",
  },
  {
    id: "okx",
    name: "OKX",
    shortCode: "OKX",
    color: "#0F172A",
    ccxtId: "okx",
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "OKX V5 Read-Only API (membutuhkan Passphrase)",
  },
  {
    id: "bingx",
    name: "BingX",
    shortCode: "BGX",
    color: "#0284C7",
    ccxtId: "bingx",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "BingX Perpetual Swap Read-Only API",
  },
  {
    id: "bitunix",
    name: "Bitunix",
    shortCode: "BTU",
    color: "#4D7C0F",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "Gunakan Multi-Paste AI, Quick Input, atau CSV Bitunix",
  },
  {
    id: "zoomex",
    name: "Zoomex",
    shortCode: "ZMX",
    color: "#15803D",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "Gunakan Multi-Paste AI, Quick Input, atau CSV Zoomex",
  },
  {
    id: "kucoin",
    name: "KuCoin",
    shortCode: "KUC",
    color: "#047857",
    ccxtId: "kucoinfutures",
    hasNativeSync: true,
    needsPassphrase: true,
    apiGuide: "KuCoin Futures Read-Only API (membutuhkan Passphrase)",
  },
  {
    id: "htx",
    name: "HTX",
    shortCode: "HTX",
    color: "#0369A1",
    ccxtId: "htx",
    hasNativeSync: true,
    needsPassphrase: false,
    apiGuide: "HTX Linear Swap Read-Only API",
  },
  {
    id: "pionex",
    name: "Pionex",
    shortCode: "PIO",
    color: "#C2410C",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "Gunakan Multi-Paste AI, Quick Input, atau CSV",
  },
  {
    id: "custom",
    name: "Custom CEX",
    shortCode: "CEX",
    color: "#334155",
    ccxtId: null,
    hasNativeSync: false,
    needsPassphrase: false,
    apiGuide: "CEX lainnya (Multi-Paste AI, Quick Input, & CSV)",
  },
];

const PRESET_MAP = new Map(EXCHANGE_PRESETS.map((p) => [p.id, p]));

export function getExchangePreset(id: string): ExchangePreset {
  return (
    PRESET_MAP.get(id.toLowerCase()) ?? {
      id,
      name: id.toUpperCase(),
      shortCode: id.slice(0, 3).toUpperCase(),
      color: "#334155",
      ccxtId: null,
      hasNativeSync: false,
      needsPassphrase: false,
      apiGuide: "Multi-Paste AI, Quick Input & CSV",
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
    badgeClass: "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-500/20",
    description: "Saldo asli pribadi. Profit & loss 100% memengaruhi dompet asli.",
  },
  trial_fund: {
    label: "Trial Fund / Bonus Voucher",
    shortLabel: "Trial Fund",
    badgeClass: "bg-amber-50 text-[#B45309] ring-1 ring-inset ring-amber-600/25",
    description:
      "100% modal voucher. Jika loss, saldo uang asli kehilangan $0. Jika profit, keuntungan cair jadi uang asli.",
  },
  loss_rebate: {
    label: "Loss Deduction Voucher (%)",
    shortLabel: "Loss Cover",
    badgeClass: "bg-[#F0FDFA] text-[#0F766E] ring-1 ring-inset ring-[#0F766E]/25",
    description:
      "Voucher menanggung persentase loss tertentu (misal 50% loss cover hingga batas nominal voucher).",
  },
  fee_rebate: {
    label: "Fee Rebate Voucher",
    shortLabel: "Fee Voucher",
    badgeClass: "bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-600/20",
    description:
      "Voucher memotong trading/funding fee, sementara PnL harga tetap memakai uang asli.",
  },
  mixed: {
    label: "Mixed (Uang Asli + Voucher)",
    shortLabel: "Mixed Margin",
    badgeClass: "bg-stone-100 text-stone-800 ring-1 ring-inset ring-stone-500/25",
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
