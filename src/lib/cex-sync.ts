import { createHmac } from "node:crypto";
import ccxt from "ccxt";
import { getExchangePreset } from "./exchanges";
import type { MarketType, TradeSide } from "./types";

export interface NormalizedApiTrade {
  externalTradeId: string;
  symbol: string;
  side: TradeSide;
  entryPrice: number | null;
  exitPrice: number | null;
  quantity: number | null;
  grossPnl: number;
  feeTotal: number;
  openedAt: string;
  closedAt: string;
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Dedicated WEEX Contract V2 Read-Only API connector using HMAC-SHA256.
 */
async function fetchWeexContractTrades(params: {
  apiKey: string;
  apiSecret: string;
  passphrase: string;
  sinceMs: number;
}): Promise<NormalizedApiTrade[]> {
  const { apiKey, apiSecret, passphrase, sinceMs } = params;
  const baseUrl = "https://api-contract.weex.com";
  const requestPath = "/capi/v2/order/historyOrders";
  const query = `?pageSize=100&createDate=${Math.max(
    sinceMs,
    Date.now() - 30 * 24 * 60 * 60 * 1000
  )}`;
  const timestamp = String(Date.now());
  const prehash = `${timestamp}GET${requestPath}${query}`;
  const sign = createHmac("sha256", apiSecret)
    .update(prehash)
    .digest("base64");

  const res = await fetch(`${baseUrl}${requestPath}${query}`, {
    method: "GET",
    headers: {
      "ACCESS-KEY": apiKey,
      "ACCESS-SIGN": sign,
      "ACCESS-TIMESTAMP": timestamp,
      "ACCESS-PASSPHRASE": passphrase,
      "Content-Type": "application/json",
      locale: "en-US",
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `WEEX API merespons HTTP ${res.status}: ${text.slice(0, 180) || "Periksa API Key, Secret, Passphrase, atau IP Whitelist"}`
    );
  }

  const json = (await res.json()) as {
    code?: string;
    msg?: string;
    data?: Array<Record<string, unknown>>;
    orderList?: Array<Record<string, unknown>>;
  };

  if (json.code && json.code !== "00000" && json.code !== "0") {
    throw new Error(`WEEX API Error (${json.code}): ${json.msg || "Gagal membaca histori order"}`);
  }

  const list = Array.isArray(json.data)
    ? json.data
    : Array.isArray(json.orderList)
      ? json.orderList
      : [];

  const normalized: NormalizedApiTrade[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const pnl =
      toNum(item.totalProfits) ??
      toNum(item.realizedPnl) ??
      toNum(item.profit) ??
      0;
    const fee = Math.abs(toNum(item.fee) ?? toNum(item.totalFee) ?? 0);
    if (pnl === 0 && fee === 0) continue;

    const rawSym = String(item.symbol || "cmt_btcusdt")
      .replace(/^cmt_/i, "")
      .toUpperCase();
    const symbol = rawSym.endsWith("USDT")
      ? `${rawSym.slice(0, -4)}/USDT`
      : rawSym;

    const typeStr = String(item.type || item.side || "").toLowerCase();
    const side: TradeSide =
      typeStr.includes("short") || typeStr === "sell" ? "short" : "long";

    const ts =
      toNum(item.utime) ?? toNum(item.ctime) ?? Date.now();
    const iso = new Date(ts).toISOString();

    normalized.push({
      externalTradeId: `weex_${String(item.orderId || item.id || `${ts}_${i}`)}`,
      symbol,
      side,
      entryPrice: toNum(item.priceAvg) ?? toNum(item.price),
      exitPrice: toNum(item.priceAvg) ?? toNum(item.price),
      quantity: toNum(item.filledQty) ?? toNum(item.size),
      grossPnl: pnl,
      feeTotal: fee,
      openedAt: iso,
      closedAt: iso,
    });
  }

  return normalized;
}

/**
 * Multi-CEX Read-Only sync using CCXT + dedicated WEEX connector.
 */
export async function fetchTradesFromCexApi(params: {
  exchangeId: string;
  apiKey: string;
  apiSecret: string;
  passphrase?: string | null;
  marketType: MarketType;
  symbolsHint?: string[];
  sinceMs?: number;
}): Promise<NormalizedApiTrade[]> {
  const {
    exchangeId,
    apiKey,
    apiSecret,
    passphrase,
    marketType,
    symbolsHint,
    sinceMs = Date.now() - 30 * 24 * 60 * 60 * 1000,
  } = params;

  if (exchangeId.toLowerCase() === "weex") {
    if (!passphrase) {
      throw new Error("WEEX API membutuhkan Passphrase.");
    }
    return fetchWeexContractTrades({
      apiKey,
      apiSecret,
      passphrase,
      sinceMs,
    });
  }

  const preset = getExchangePreset(exchangeId);
  const ccxtId = preset.ccxtId || exchangeId.toLowerCase();

  const ExchangeMap = ccxt as unknown as Record<
    string,
    new (config: Record<string, unknown>) => {
      has: Record<string, boolean | string>;
      options: Record<string, unknown>;
      fetchMyTrades: (
        symbol?: string,
        since?: number,
        limit?: number,
        params?: Record<string, unknown>
      ) => Promise<Array<Record<string, unknown>>>;
    }
  >;

  const ExchangeClass = ExchangeMap[ccxtId];
  if (!ExchangeClass) {
    throw new Error(
      `CEX "${exchangeId}" belum mendukung direct API sync; gunakan Import CSV atau Quick Input.`
    );
  }

  const config: Record<string, unknown> = {
    apiKey,
    secret: apiSecret,
    enableRateLimit: true,
    timeout: 20000,
    options: {
      defaultType: marketType === "spot" ? "spot" : "swap",
    },
  };

  if (passphrase) {
    config.password = passphrase;
  }

  const client = new ExchangeClass(config);

  const defaultSymbols =
    symbolsHint && symbolsHint.length > 0
      ? symbolsHint
      : ["BTC/USDT:USDT", "ETH/USDT:USDT", "SOL/USDT:USDT"];

  let rawTrades: Array<Record<string, unknown>> = [];

  try {
    // First attempt without symbol filter (works on Bybit V5, OKX, Gate.io, Bitget)
    rawTrades = await client.fetchMyTrades(undefined, sinceMs, 100);
  } catch {
    // Exchanges like Binance USD-M require explicit symbol per request
    const collected: Array<Record<string, unknown>> = [];
    for (let i = 0; i < defaultSymbols.length; i++) {
      try {
        const symTrades = await client.fetchMyTrades(
          defaultSymbols[i],
          sinceMs,
          50
        );
        collected.push(...symTrades);
      } catch {
        // Try spot/linear fallback format e.g. BTC/USDT
        const plainSym = defaultSymbols[i].split(":")[0];
        try {
          const fallbackTrades = await client.fetchMyTrades(
            plainSym,
            sinceMs,
            50
          );
          collected.push(...fallbackTrades);
        } catch {
          // Ignore symbols not traded on this exchange
        }
      }
    }
    rawTrades = collected;
  }

  const normalized: NormalizedApiTrade[] = [];

  for (let i = 0; i < rawTrades.length; i++) {
    const tr = rawTrades[i];
    const info = (tr.info ?? {}) as Record<string, unknown>;

    const realizedPnl =
      toNum(info.closedPnl) ??
      toNum(info.execPnl) ??
      toNum(info.realizedPnl) ??
      toNum(info.realized_pnl) ??
      toNum(info.pnl) ??
      toNum(info.profit) ??
      toNum(info.fillPnl) ??
      0;

    const feeObj = (tr.fee ?? {}) as Record<string, unknown>;
    const feeCost = Math.abs(
      toNum(feeObj.cost) ??
        toNum(info.execFee) ??
        toNum(info.commission) ??
        toNum(info.fee) ??
        0
    );

    // Skip pure opening executions that carry zero realized PnL in futures
    if (marketType !== "spot" && realizedPnl === 0) {
      continue;
    }

    const rawSym = String(tr.symbol || info.symbol || "BTC/USDT").split(":")[0];
    const rawSide = String(tr.side || info.side || "buy").toLowerCase();
    // In futures, a closing fill of "sell" typically closed a "long" position (unless positionSide is explicit)
    const posSide = String(
      info.positionSide || info.posSide || ""
    ).toLowerCase();
    let side: TradeSide = "long";
    if (posSide === "short") {
      side = "short";
    } else if (posSide === "long") {
      side = "long";
    } else {
      // Closing fill: selling closes a long, buying closes a short
      side = rawSide === "sell" ? "long" : "short";
    }

    const price = toNum(tr.price);
    const amount = toNum(tr.amount);
    const ts = toNum(tr.timestamp) ?? Date.now();
    const iso = new Date(ts).toISOString();
    const id = String(tr.id || info.execId || info.tradeId || `${ts}_${i}`);

    normalized.push({
      externalTradeId: `${ccxtId}_${id}`,
      symbol: rawSym,
      side,
      entryPrice: null,
      exitPrice: price,
      quantity: amount,
      grossPnl: realizedPnl,
      feeTotal: feeCost,
      openedAt: iso,
      closedAt: iso,
    });
  }

  return normalized;
}
