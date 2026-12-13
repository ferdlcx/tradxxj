import Papa from "papaparse";
import { calculateDualPnl } from "./pnl";
import type { MarginSource, TradeSide } from "./types";

export interface ParsedCsvTrade {
  tempId: string;
  symbol: string;
  side: TradeSide;
  leverage: number;
  entryPrice: number | null;
  exitPrice: number | null;
  quantity: number | null;
  grossPnl: number;
  feeTotal: number;
  marginSource: MarginSource;
  voucherCoveragePct: number;
  rawNetPnl: number;
  voucherAbsorbedLoss: number;
  realNetPnl: number;
  openedAt: string;
  closedAt: string;
  externalTradeId: string | null;
}

function cleanNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw)
    .replace(/[$,USDT\s%+]/gi, "")
    .trim();
  if (!str || str === "--" || str === "-") return null;
  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

function pickField(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (let i = 0; i < candidates.length; i++) {
    const target = candidates[i].toLowerCase();
    for (let j = 0; j < keys.length; j++) {
      const k = keys[j].trim().toLowerCase();
      if (k === target || k.includes(target)) {
        const val = row[keys[j]];
        if (val !== undefined && val !== null && String(val).trim() !== "") {
          return val;
        }
      }
    }
  }
  return undefined;
}

function normalizeSymbol(raw: unknown): string {
  const s = String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[-_]/g, "/")
    .replace(/PERP|SWAP|USDT$/i, (m) => (m.toUpperCase() === "USDT" ? "/USDT" : ""));
  if (!s) return "BTC/USDT";
  if (s.includes("/")) {
    return s.replace(/\/+/g, "/");
  }
  return `${s}/USDT`;
}

function normalizeSide(raw: unknown): TradeSide {
  const s = String(raw || "").trim().toLowerCase();
  // Note: In Bybit "Closed P&L", "Close Long" or "Sell" when closing a Long can mean Long position;
  // check explicit "long"/"short" first
  if (s.includes("close short") || s === "short" || s.includes("open short")) {
    return "short";
  }
  if (s.includes("close long") || s === "long" || s.includes("open long")) {
    return "long";
  }
  if (s === "sell") return "short";
  return "long";
}

function normalizeDate(raw: unknown): string {
  if (!raw) return new Date().toISOString();
  const str = String(raw).trim();
  if (/^\d{10}$/.test(str)) {
    return new Date(Number(str) * 1000).toISOString();
  }
  if (/^\d{13}$/.test(str)) {
    return new Date(Number(str)).toISOString();
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return new Date().toISOString();
}

export function parseUniversalCexCsv(
  csvText: string,
  defaultMarginSource: MarginSource = "real",
  defaultCoveragePct = 100
): ParsedCsvTrade[] {
  const parsed = Papa.parse<Record<string, unknown>>(csvText.trim(), {
    header: true,
    skipEmptyLines: true,
  });

  const results: ParsedCsvTrade[] = [];

  for (let i = 0; i < parsed.data.length; i++) {
    const row = parsed.data[i];

    const rawSymbol = pickField(row, [
      "symbol",
      "contracts",
      "contract",
      "pair",
      "instrument",
      "market",
      "futures",
    ]);

    const rawPnl = pickField(row, [
      "closed p&l",
      "closed pnl",
      "realized pnl",
      "realized profit",
      "realized_pnl",
      "closing pnl",
      "profit",
      "pnl",
    ]);

    const pnlNum = cleanNumber(rawPnl);
    if (!rawSymbol && pnlNum === null) {
      continue;
    }

    const grossPnl = pnlNum ?? 0;
    const rawFee = pickField(row, [
      "trading fee",
      "open fee",
      "close fee",
      "commission",
      "fee",
    ]);
    const feeTotal = Math.abs(cleanNumber(rawFee) ?? 0);

    const rawSide = pickField(row, [
      "position side",
      "direction",
      "trade side",
      "close type",
      "side",
      "type",
    ]);

    const entryPrice = cleanNumber(
      pickField(row, [
        "entry price",
        "avg entry price",
        "open price",
        "average open",
        "price",
      ])
    );
    const exitPrice = cleanNumber(
      pickField(row, [
        "exit price",
        "avg exit price",
        "close price",
        "average close",
        "fill price",
      ])
    );
    const quantity = cleanNumber(
      pickField(row, [
        "closed qty",
        "closed size",
        "quantity",
        "executed",
        "qty",
        "amount",
        "size",
      ])
    );
    const leverage = Math.max(
      1,
      cleanNumber(pickField(row, ["leverage", "lev"])) ?? 10
    );

    const closedAt = normalizeDate(
      pickField(row, [
        "trade time",
        "closed time",
        "close time",
        "update time",
        "date(utc)",
        "time",
        "created time",
        "date",
      ])
    );

    const rawOrderId = pickField(row, [
      "order id",
      "trade id",
      "position id",
      "id",
    ]);

    // Check if CSV row itself mentions bonus/voucher/trial
    const rowNotes = String(
      pickField(row, ["remark", "note", "margin mode", "voucher", "bonus"]) ?? ""
    ).toLowerCase();
    const detectedSource: MarginSource =
      rowNotes.includes("trial") ||
      rowNotes.includes("bonus") ||
      rowNotes.includes("voucher")
        ? "trial_fund"
        : defaultMarginSource;

    const coverage =
      detectedSource === "trial_fund"
        ? 100
        : detectedSource === "real"
          ? 0
          : defaultCoveragePct;

    const dual = calculateDualPnl({
      grossPnl,
      feeTotal,
      marginSource: detectedSource,
      voucherCoveragePct: coverage,
    });

    const symbol = normalizeSymbol(rawSymbol);
    const externalId = rawOrderId
      ? `csv_${String(rawOrderId).trim()}`
      : `csv_${symbol}_${closedAt}_${grossPnl}_${i}`;

    results.push({
      tempId: `${i}_${Date.now()}`,
      symbol,
      side: normalizeSide(rawSide),
      leverage,
      entryPrice,
      exitPrice,
      quantity,
      grossPnl,
      feeTotal,
      marginSource: detectedSource,
      voucherCoveragePct: coverage,
      rawNetPnl: dual.rawNetPnl,
      voucherAbsorbedLoss: dual.voucherAbsorbedLoss,
      realNetPnl: dual.realNetPnl,
      openedAt: closedAt,
      closedAt,
      externalTradeId: externalId,
    });
  }

  return results;
}
