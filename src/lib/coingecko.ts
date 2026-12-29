import type {
  CoinGeckoMarketPayload,
  CoinGeckoQuote,
  CoinGeckoSearchCoin,
  FiatCurrencyCode,
  PortfolioAsset,
} from "./types";

export interface CryptoPreset {
  coinId: string;
  symbol: string;
  name: string;
  color: string;
}

export const POPULAR_CRYPTO_COINS: CryptoPreset[] = [
  { coinId: "tether", symbol: "USDT", name: "Tether USD", color: "#0D9488" },
  { coinId: "usd-coin", symbol: "USDC", name: "USD Coin", color: "#2563EB" },
  { coinId: "bitcoin", symbol: "BTC", name: "Bitcoin", color: "#D97706" },
  { coinId: "ethereum", symbol: "ETH", name: "Ethereum", color: "#4F46E5" },
  { coinId: "solana", symbol: "SOL", name: "Solana", color: "#059669" },
  { coinId: "binancecoin", symbol: "BNB", name: "BNB", color: "#CA8A04" },
  { coinId: "ripple", symbol: "XRP", name: "XRP", color: "#0284C7" },
  { coinId: "dogecoin", symbol: "DOGE", name: "Dogecoin", color: "#B45309" },
  { coinId: "sui", symbol: "SUI", name: "Sui", color: "#0EA5E9" },
  {
    coinId: "the-open-network",
    symbol: "TON",
    name: "Toncoin",
    color: "#0369A1",
  },
  { coinId: "tron", symbol: "TRX", name: "TRON", color: "#DC2626" },
  { coinId: "pepe", symbol: "PEPE", name: "Pepe", color: "#16A34A" },
  { coinId: "cardano", symbol: "ADA", name: "Cardano", color: "#1D4ED8" },
  { coinId: "avalanche-2", symbol: "AVAX", name: "Avalanche", color: "#E11D48" },
  { coinId: "chainlink", symbol: "LINK", name: "Chainlink", color: "#2563EB" },
  { coinId: "pax-gold", symbol: "PAXG", name: "PAX Gold", color: "#A16207" },
];

export interface FiatPreset {
  code: FiatCurrencyCode;
  name: string;
  prefix: string;
  color: string;
  fallbackPerUsd: number; // How many units of this fiat equal 1 USD
}

export const SUPPORTED_FIAT_CURRENCIES: FiatPreset[] = [
  {
    code: "IDR",
    name: "Rupiah Indonesia",
    prefix: "Rp",
    color: "#0F766E",
    fallbackPerUsd: 16250,
  },
  {
    code: "USD",
    name: "US Dollar",
    prefix: "$",
    color: "#047857",
    fallbackPerUsd: 1,
  },
  {
    code: "SGD",
    name: "Singapore Dollar",
    prefix: "S$",
    color: "#0369A1",
    fallbackPerUsd: 1.35,
  },
  {
    code: "MYR",
    name: "Malaysian Ringgit",
    prefix: "RM",
    color: "#1D4ED8",
    fallbackPerUsd: 4.45,
  },
  {
    code: "EUR",
    name: "Euro",
    prefix: "€",
    color: "#334155",
    fallbackPerUsd: 0.95,
  },
  {
    code: "JPY",
    name: "Japanese Yen",
    prefix: "¥",
    color: "#B91C1C",
    fallbackPerUsd: 154,
  },
  {
    code: "GBP",
    name: "British Pound",
    prefix: "£",
    color: "#475569",
    fallbackPerUsd: 0.79,
  },
  {
    code: "AUD",
    name: "Australian Dollar",
    prefix: "A$",
    color: "#0D9488",
    fallbackPerUsd: 1.56,
  },
];

const PALETTE_COLORS = [
  "#0F766E",
  "#0284C7",
  "#D97706",
  "#059669",
  "#2563EB",
  "#B45309",
  "#E11D48",
  "#475569",
];

export function pickAssetColor(symbol: string): string {
  const cryptoMatch = POPULAR_CRYPTO_COINS.find(
    (c) => c.symbol.toUpperCase() === symbol.toUpperCase()
  );
  if (cryptoMatch) return cryptoMatch.color;
  const fiatMatch = SUPPORTED_FIAT_CURRENCIES.find(
    (f) => f.code === symbol.toUpperCase()
  );
  if (fiatMatch) return fiatMatch.color;
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) | 0;
  }
  return PALETTE_COLORS[Math.abs(hash) % PALETTE_COLORS.length];
}

export function buildCoinGeckoSimplePriceUrl(coinIds: string[]): string {
  const uniqueIds = Array.from(
    new Set([
      "tether",
      "usd-coin",
      ...coinIds.map((s) => s.trim().toLowerCase()).filter(Boolean),
    ])
  );
  const vs = "usd,idr,sgd,myr,eur,jpy,gbp,aud";
  return `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
    uniqueIds.join(",")
  )}&vs_currencies=${vs}&include_24hr_change=true&include_last_updated_at=true`;
}

export function parseCoinGeckoSimplePrice(
  raw: Record<string, Record<string, number | undefined>>
): CoinGeckoMarketPayload {
  const refStable = raw["usd-coin"] ?? raw["tether"] ?? {};
  const usdToIdr =
    typeof refStable.idr === "number" && refStable.idr > 1000
      ? refStable.idr
      : 16250;

  const fiatUsdRates: Record<FiatCurrencyCode, number> = {
    USD: 1,
    IDR: 1 / usdToIdr,
    SGD: 1 / (Number(refStable.sgd) || 1.35),
    MYR: 1 / (Number(refStable.myr) || 4.45),
    EUR: 1 / (Number(refStable.eur) || 0.95),
    JPY: 1 / (Number(refStable.jpy) || 154),
    GBP: 1 / (Number(refStable.gbp) || 0.79),
    AUD: 1 / (Number(refStable.aud) || 1.56),
  };

  const quotes: Record<string, CoinGeckoQuote> = {};
  for (const [coinId, entry] of Object.entries(raw)) {
    if (!entry || typeof entry !== "object") continue;
    const usd = Number(entry.usd) || 0;
    const idr = Number(entry.idr) || usd * usdToIdr;
    quotes[coinId.toLowerCase()] = {
      usd,
      idr,
      usd24hChange: Number(entry.usd_24h_change) || 0,
      lastUpdatedAt: entry.last_updated_at
        ? Number(entry.last_updated_at) * 1000
        : null,
    };
  }

  return {
    usdToIdr,
    fiatUsdRates,
    quotes,
    fetchedAt: new Date().toISOString(),
    source: "coingecko",
  };
}

export function buildFallbackMarketPayload(): CoinGeckoMarketPayload {
  const fiatUsdRates = SUPPORTED_FIAT_CURRENCIES.reduce(
    (acc, f) => {
      acc[f.code] = 1 / f.fallbackPerUsd;
      return acc;
    },
    {} as Record<FiatCurrencyCode, number>
  );

  return {
    usdToIdr: 16250,
    fiatUsdRates,
    quotes: {
      tether: { usd: 1, idr: 16250, usd24hChange: 0, lastUpdatedAt: null },
      "usd-coin": { usd: 1, idr: 16250, usd24hChange: 0, lastUpdatedAt: null },
    },
    fetchedAt: new Date().toISOString(),
    source: "fallback",
  };
}

/**
 * Fetches live CoinGecko prices via our Next.js API route first,
 * falling back directly to CoinGecko's CORS-enabled public endpoint
 * from the browser if serverless shared IP hits a 429 rate-limit.
 */
export async function fetchLiveMarketData(
  coinIds: string[]
): Promise<CoinGeckoMarketPayload> {
  const cleanIds = Array.from(
    new Set([
      "tether",
      "usd-coin",
      ...coinIds.map((c) => c.trim().toLowerCase()).filter(Boolean),
    ])
  );

  try {
    const res = await fetch(
      `/api/market?ids=${encodeURIComponent(cleanIds.join(","))}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = (await res.json()) as CoinGeckoMarketPayload;
      if (data && data.source === "coingecko") {
        return data;
      }
    }
  } catch {
    // Fall through to direct browser CoinGecko request
  }

  try {
    const directRes = await fetch(buildCoinGeckoSimplePriceUrl(cleanIds), {
      headers: { Accept: "application/json" },
    });
    if (directRes.ok) {
      const raw = (await directRes.json()) as Record<
        string,
        Record<string, number | undefined>
      >;
      return parseCoinGeckoSimplePrice(raw);
    }
  } catch {
    // Return safe fallback rates
  }

  return buildFallbackMarketPayload();
}

export async function searchCoinGeckoCoins(
  query: string
): Promise<CoinGeckoSearchCoin[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  try {
    const res = await fetch(`/api/market?search=${encodeURIComponent(q)}`);
    if (res.ok) {
      const json = (await res.json()) as { coins?: CoinGeckoSearchCoin[] };
      if (Array.isArray(json.coins)) return json.coins;
    }
  } catch {
    // Fall through to direct browser CoinGecko search
  }

  try {
    const directRes = await fetch(
      `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`,
      { headers: { Accept: "application/json" } }
    );
    if (directRes.ok) {
      const raw = (await directRes.json()) as {
        coins?: Array<{
          id?: string;
          symbol?: string;
          name?: string;
          market_cap_rank?: number | null;
          thumb?: string | null;
        }>;
      };
      return (raw.coins ?? []).slice(0, 12).map((c) => ({
        id: String(c.id || ""),
        symbol: String(c.symbol || "").toUpperCase(),
        name: String(c.name || ""),
        marketCapRank: c.market_cap_rank ?? null,
        thumb: c.thumb ?? null,
      }));
    }
  } catch {
    // Ignore
  }

  return [];
}

export function computeWeightedSpotCost(
  prevQty: number,
  prevCost: number,
  addQty: number,
  buyPrice: number
): { totalQty: number; newCostPrice: number } {
  const safePrevQty = Math.max(0, Number(prevQty) || 0);
  const safePrevCost = Math.max(0, Number(prevCost) || 0);
  const safeAddQty = Math.max(0, Number(addQty) || 0);
  const safeBuyPrice = Math.max(0, Number(buyPrice) || 0);
  const totalQty = safePrevQty + safeAddQty;
  if (totalQty <= 0) {
    return { totalQty: 0, newCostPrice: 0 };
  }
  if (safePrevQty <= 0 || safePrevCost <= 0) {
    return { totalQty, newCostPrice: safeBuyPrice };
  }
  if (safeAddQty <= 0 || safeBuyPrice <= 0) {
    return { totalQty, newCostPrice: safePrevCost };
  }
  const newCostPrice =
    (safePrevCost * safePrevQty + safeBuyPrice * safeAddQty) / totalQty;
  return { totalQty, newCostPrice };
}

export function evaluateAssetValuation(
  asset: PortfolioAsset,
  market: CoinGeckoMarketPayload
): {
  unitPriceUsd: number;
  unitPriceIdr: number;
  valueUsd: number;
  valueIdr: number;
  costBasisUsd: number | null;
  change24hPct: number | null;
  unrealizedPnlUsd: number | null;
  unrealizedPnlPct: number | null;
  priceUnavailable: boolean;
} {
  if (asset.kind === "fiat") {
    const code = asset.symbol.toUpperCase() as FiatCurrencyCode;
    const unitUsd = market.fiatUsdRates[code] ?? (code === "USD" ? 1 : 1 / 16250);
    const unitIdr = code === "IDR" ? 1 : unitUsd * market.usdToIdr;
    const valueUsd = asset.quantity * unitUsd;
    const valueIdr = code === "IDR" ? asset.quantity : valueUsd * market.usdToIdr;
    return {
      unitPriceUsd: unitUsd,
      unitPriceIdr: unitIdr,
      valueUsd,
      valueIdr,
      costBasisUsd: null,
      change24hPct: null,
      unrealizedPnlUsd: null,
      unrealizedPnlPct: null,
      priceUnavailable: false,
    };
  }

  const quote = market.quotes[asset.coinId.toLowerCase()];
  const unitPriceUsd = quote ? quote.usd : 0;
  const unitPriceIdr = quote ? quote.idr : unitPriceUsd * market.usdToIdr;
  const valueUsd = asset.quantity * unitPriceUsd;
  const valueIdr = asset.quantity * unitPriceIdr;
  const priceUnavailable = unitPriceUsd <= 0;

  let costBasisUsd: number | null = null;
  let unrealizedPnlUsd: number | null = null;
  let unrealizedPnlPct: number | null = null;
  if (asset.avgBuyUsd !== null && asset.avgBuyUsd > 0 && asset.quantity > 0) {
    costBasisUsd = asset.quantity * asset.avgBuyUsd;
    if (unitPriceUsd > 0) {
      unrealizedPnlUsd = valueUsd - costBasisUsd;
      unrealizedPnlPct =
        costBasisUsd > 0 ? ((valueUsd - costBasisUsd) / costBasisUsd) * 100 : null;
    }
  }

  return {
    unitPriceUsd,
    unitPriceIdr,
    valueUsd,
    valueIdr,
    costBasisUsd,
    change24hPct: quote ? quote.usd24hChange : null,
    unrealizedPnlUsd,
    unrealizedPnlPct,
    priceUnavailable,
  };
}

/**
 * Compact encoding for Supabase user_metadata (keeps JWT payload ultra-small).
 */
export interface CompactAssetTuple {
  i: string; // id
  k: "c" | "f"; // kind
  c: string; // coinId
  s: string; // symbol
  n: string; // name
  q: number; // quantity
  l: string; // location
  b?: number | null; // avgBuyUsd
  u?: string; // updatedAt
}

export function packAssetsForMetadata(
  assets: PortfolioAsset[]
): CompactAssetTuple[] {
  return assets.slice(0, 40).map((a) => ({
    i: a.id.slice(0, 16),
    k: a.kind === "fiat" ? "f" : "c",
    c: a.coinId.slice(0, 48),
    s: a.symbol.toUpperCase().slice(0, 12),
    n: a.name.slice(0, 36),
    q: Number(a.quantity) || 0,
    l: (a.location || "Dompet").slice(0, 28),
    ...(a.avgBuyUsd && a.avgBuyUsd > 0 ? { b: a.avgBuyUsd } : {}),
  }));
}

export function unpackAssetsFromMetadata(raw: unknown): PortfolioAsset[] {
  if (!Array.isArray(raw)) return [];
  const out: PortfolioAsset[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    // Support both compact and full shapes
    const symbol = String(rec.s ?? rec.symbol ?? "").toUpperCase();
    const coinId = String(rec.c ?? rec.coinId ?? symbol.toLowerCase());
    const quantity = Number(rec.q ?? rec.quantity) || 0;
    if (!symbol || quantity < 0) continue;
    const kind =
      rec.k === "f" || rec.kind === "fiat" ? ("fiat" as const) : ("crypto" as const);
    out.push({
      id: String(rec.i ?? rec.id ?? `${symbol}-${out.length}`),
      kind,
      coinId,
      symbol,
      name: String(rec.n ?? rec.name ?? symbol),
      quantity,
      location: String(rec.l ?? rec.location ?? "Dompet Utama"),
      avgBuyUsd:
        rec.b !== undefined && rec.b !== null && Number(rec.b) > 0
          ? Number(rec.b)
          : rec.avgBuyUsd !== undefined &&
              rec.avgBuyUsd !== null &&
              Number(rec.avgBuyUsd) > 0
            ? Number(rec.avgBuyUsd)
            : null,
      color: pickAssetColor(symbol),
      updatedAt: String(rec.u ?? rec.updatedAt ?? new Date().toISOString()),
    });
  }
  return out;
}

export function formatIdr(val: number, withPlus = false): string {
  const sign = val > 0 ? (withPlus ? "+" : "") : val < 0 ? "-" : "";
  return `${sign}Rp ${Math.round(Math.abs(val)).toLocaleString("id-ID")}`;
}
