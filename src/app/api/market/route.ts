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

  // Mode 2: Live CoinGecko Prices (Crypto + Fiat FX rates)
  const rawIds = searchParams.get("ids") || "tether,usd-coin,bitcoin,ethereum,solana";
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

  try {
    const url = buildCoinGeckoSimplePriceUrl(idsList);
    const res = await fetch(url, { headers, cache: "no-store" });
    if (!res.ok) {
      return NextResponse.json(
        { error: `CoinGecko HTTP ${res.status}` },
        { status: res.status }
      );
    }
    const raw = (await res.json()) as Record<
      string,
      Record<string, number | undefined>
    >;
    const payload = parseCoinGeckoSimplePrice(raw);
    priceCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      payload,
    });
    return NextResponse.json(payload);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Market fetch error" },
      { status: 502 }
    );
  }
}
