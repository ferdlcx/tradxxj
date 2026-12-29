import { NextResponse } from "next/server";
import {
  buildCoinGeckoSimplePriceUrl,
  parseCoinGeckoSimplePrice,
} from "@/lib/coingecko";
import type { CoinGeckoMarketPayload, CoinGeckoSearchCoin } from "@/lib/types";

const priceCache = new Map<
  string,
  { expiresAt: number; payload: CoinGeckoMarketPayload }
>();

const CACHE_TTL_MS = 35_000;

const COINGECKO_TO_BINANCE_SYMBOL: Record<string, string> = {
  bitcoin: "BTCUSDT",
  ethereum: "ETHUSDT",
  solana: "SOLUSDT",
  binancecoin: "BNBUSDT",
  ripple: "XRPUSDT",
  dogecoin: "DOGEUSDT",
  sui: "SUIUSDT",
  "the-open-network": "TONUSDT",
  tron: "TRXUSDT",
  pepe: "PEPEUSDT",
  cardano: "ADAUSDT",
  "avalanche-2": "AVAXUSDT",
  chainlink: "LINKUSDT",
  "pax-gold": "PAXGUSDT",
};

async function fetchFallbackFiatRates(): Promise<{
  usdToIdr: number;
  rates: Record<string, number>;
}> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const json = (await res.json()) as { rates?: Record<string, number> };
      const rates = json.rates ?? {};
      const usdToIdr = Number(rates.IDR) > 1000 ? Number(rates.IDR) : 16250;
      return { usdToIdr, rates };
    }
  } catch {
    // Use safe default FX rates
  }
  return {
    usdToIdr: 16250,
    rates: {
      IDR: 16250,
      SGD: 1.35,
      MYR: 4.45,
      EUR: 0.95,
      JPY: 154,
      GBP: 0.79,
      AUD: 1.56,
    },
  };
}

async function fetchBinanceQuotesForIds(
  coinIds: string[],
  usdToIdr: number
): Promise<Record<string, { usd: number; idr: number; usd24hChange: number; lastUpdatedAt: number | null }>> {
  const symbolToIds = new Map<string, string[]>();
  for (const id of coinIds) {
    const bSym = COINGECKO_TO_BINANCE_SYMBOL[id.toLowerCase()];
    if (!bSym) continue;
    const arr = symbolToIds.get(bSym) ?? [];
    arr.push(id.toLowerCase());
    symbolToIds.set(bSym, arr);
  }
  const symbols = Array.from(symbolToIds.keys());
  if (symbols.length === 0) return {};

  try {
    const url = `https://api.binance.com/api/v3/ticker/24hr?symbols=${encodeURIComponent(
      JSON.stringify(symbols)
    )}`;
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return {};
    const rows = (await res.json()) as Array<{
      symbol?: string;
      lastPrice?: string;
      priceChangePercent?: string;
      closeTime?: number;
    }>;
    const out: Record<
      string,
      { usd: number; idr: number; usd24hChange: number; lastUpdatedAt: number | null }
    > = {};
    for (const row of rows) {
      const sym = String(row.symbol || "").toUpperCase();
      const mappedIds = symbolToIds.get(sym);
      const usd = Number(row.lastPrice) || 0;
      if (!mappedIds || usd <= 0) continue;
      for (const id of mappedIds) {
        out[id] = {
          usd,
          idr: usd * usdToIdr,
          usd24hChange: Number(row.priceChangePercent) || 0,
          lastUpdatedAt: typeof row.closeTime === "number" ? row.closeTime : Date.now(),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const searchQuery = searchParams.get("search");

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (process.env.COINGECKO_DEMO_API_KEY) {
    headers["x-cg-demo-api-key"] = process.env.COINGECKO_DEMO_API_KEY;
  }

  // Mode 1: CoinGecko Search for any token
  if (searchQuery !== null) {
    const q = searchQuery.trim();
    if (q.length < 2) {
      return NextResponse.json({ coins: [] });
    }
    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`,
        { headers, next: { revalidate: 300 } }
      );
      if (!res.ok) {
        return NextResponse.json(
          { error: `CoinGecko search HTTP ${res.status}` },
          { status: res.status }
        );
      }
      const raw = (await res.json()) as {
        coins?: Array<{
          id?: string;
          symbol?: string;
          name?: string;
          market_cap_rank?: number | null;
          thumb?: string | null;
        }>;
      };
      const coins: CoinGeckoSearchCoin[] = (raw.coins ?? [])
        .slice(0, 12)
        .map((c) => ({
          id: String(c.id || ""),
          symbol: String(c.symbol || "").toUpperCase(),
          name: String(c.name || ""),
          marketCapRank: c.market_cap_rank ?? null,
          thumb: c.thumb ?? null,
        }));
      return NextResponse.json({ coins });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Search failed" },
        { status: 502 }
      );
    }
  }

  // Mode 2: Live CoinGecko Prices (Crypto + Fiat FX rates) with Binance + FX Fallback
  const rawIds =
    searchParams.get("ids") || "tether,usd-coin,bitcoin,ethereum,solana";
  const idsList = Array.from(
    new Set(
      rawIds
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    )
  )
    .slice(0, 50)
    .sort();

  const cacheKey = idsList.join(",");
  const cached = priceCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.payload);
  }

  let payload: CoinGeckoMarketPayload | null = null;

  try {
    const url = buildCoinGeckoSimplePriceUrl(idsList);
    const res = await fetch(url, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const raw = (await res.json()) as Record<
        string,
        Record<string, number | undefined>
      >;
      payload = parseCoinGeckoSimplePrice(raw);
    }
  } catch {
    // Fall through to Binance + ER-API fallback
  }

  if (payload) {
    // Fill any missing supported crypto quotes via Binance public ticker
    const missingIds = idsList.filter(
      (id) =>
        id !== "tether" &&
        id !== "usd-coin" &&
        COINGECKO_TO_BINANCE_SYMBOL[id] &&
        !(payload!.quotes[id]?.usd > 0)
    );
    if (missingIds.length > 0) {
      const patched = await fetchBinanceQuotesForIds(
        missingIds,
        payload.usdToIdr
      );
      payload = {
        ...payload,
        quotes: {
          ...payload.quotes,
          ...patched,
        },
      };
    }

    priceCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });
    return NextResponse.json(payload);
  }

  // Full fallback: FX from open.er-api.com + Crypto from Binance Public API
  const fx = await fetchFallbackFiatRates();
  const binanceQuotes = await fetchBinanceQuotesForIds(idsList, fx.usdToIdr);

  if (Object.keys(binanceQuotes).length > 0) {
    const fallbackPayload: CoinGeckoMarketPayload = {
      usdToIdr: fx.usdToIdr,
      fiatUsdRates: {
        USD: 1,
        IDR: 1 / fx.usdToIdr,
        SGD: 1 / (Number(fx.rates.SGD) || 1.35),
        MYR: 1 / (Number(fx.rates.MYR) || 4.45),
        EUR: 1 / (Number(fx.rates.EUR) || 0.95),
        JPY: 1 / (Number(fx.rates.JPY) || 154),
        GBP: 1 / (Number(fx.rates.GBP) || 0.79),
        AUD: 1 / (Number(fx.rates.AUD) || 1.56),
      },
      quotes: {
        tether: {
          usd: 1,
          idr: fx.usdToIdr,
          usd24hChange: 0,
          lastUpdatedAt: Date.now(),
        },
        "usd-coin": {
          usd: 1,
          idr: fx.usdToIdr,
          usd24hChange: 0,
          lastUpdatedAt: Date.now(),
        },
        ...binanceQuotes,
      },
      fetchedAt: new Date().toISOString(),
      source: "coingecko",
    };

    priceCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload: fallbackPayload,
    });
    return NextResponse.json(fallbackPayload);
  }

  return NextResponse.json(
    { error: "Gagal mengambil harga live dari CoinGecko maupun Binance" },
    { status: 502 }
  );
}
