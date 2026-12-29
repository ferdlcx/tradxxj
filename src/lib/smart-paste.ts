import Papa from "papaparse";
import { getExchangePreset } from "./exchanges";
import { calculateDualPnl } from "./pnl";
import type { CexAccount, MarginSource, Trade, TradeSide } from "./types";

export type DedupeStatus = "new" | "duplicate_db" | "duplicate_batch";

export interface SmartPasteRow {
  tempId: string;
  selected: boolean;
  dedupeStatus: DedupeStatus;
  dedupeReason: string | null;
  exchangeId: string;
  exchangeName: string;
  matchedAccountId: string | null;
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
  hasExplicitTime: boolean;
  notes: string | null;
  externalTradeId: string;
  fingerprint: string;
}

const KNOWN_CEX_ALIASES: Record<string, string> = {
  bybit: "bybit",
  byb: "bybit",
  binance: "binance",
  bin: "binance",
  "binance futures": "binance",
  binanceusdm: "binance",
  gate: "gateio",
  "gate.io": "gateio",
  gateio: "gateio",
  weex: "weex",
  wex: "weex",
  bitget: "bitget",
  bgt: "bitget",
  mexc: "mexc",
  mxc: "mexc",
  okx: "okx",
  okex: "okx",
  bingx: "bingx",
  bgx: "bingx",
  bitunix: "bitunix",
  btu: "bitunix",
  zoomex: "zoomex",
  zmx: "zoomex",
  kucoin: "kucoin",
  htx: "htx",
  huobi: "htx",
  pionex: "pionex",
};

export function normalizeExchangeSlug(raw: unknown, fallback = "bybit"): {
  exchangeId: string;
  exchangeName: string;
} {
  const cleaned = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.\s_-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "auto") {
    const preset = getExchangePreset(fallback);
    return { exchangeId: preset.id, exchangeName: preset.name };
  }
  const mapped = KNOWN_CEX_ALIASES[cleaned] ?? cleaned.replace(/[\s.]+/g, "");
  const preset = getExchangePreset(mapped);
  const isKnown = KNOWN_CEX_ALIASES[cleaned] || preset.id === mapped;
  return {
    exchangeId: mapped,
    exchangeName: isKnown ? preset.name : String(raw).trim().toUpperCase(),
  };
}

export function normalizePairSymbol(raw: unknown): string {
  let s = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/^CMT_/i, "")
    .replace(/\s*(PERPETUAL|PERP|SWAP|FUTURES|LINEAR|USDT-M)\s*/gi, "")
    .replace(/\.P$/i, "")
    .replace(/[-_]/g, "/");

  if (!s) return "BTC/USDT";

  // Collapse BTC/USDT/USDT -> BTC/USDT
  s = s.replace(/\/USDT\/USDT$/i, "/USDT");

  if (!s.includes("/")) {
    if (s.endsWith("USDT") && s.length > 4) {
      return `${s.slice(0, -4)}/USDT`;
    }
    if (s.endsWith("USDC") && s.length > 4) {
      return `${s.slice(0, -4)}/USDC`;
    }
    return `${s}/USDT`;
  }
  return s.replace(/\/+/g, "/");
}

export function parseSmartNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  let str = String(raw)
    .replace(/USDT|USDC|USD|\$|%|x|X/g, "")
    .replace(/\s+/g, "")
    .trim();

  if (!str || str === "-" || str === "--" || str.toLowerCase() === "na") {
    return null;
  }

  // Smart decimal comma vs thousands comma handling:
  // "1,250.50" -> "1250.50"
  // "-18,50" -> "-18.50"
  if (str.includes(",") && str.includes(".")) {
    if (str.lastIndexOf(",") < str.lastIndexOf(".")) {
      str = str.replace(/,/g, "");
    } else {
      str = str.replace(/\./g, "").replace(",", ".");
    }
  } else if (str.includes(",") && !str.includes(".")) {
    const parts = str.split(",");
    if (parts.length === 2 && parts[1].length <= 2) {
      str = str.replace(",", ".");
    } else {
      str = str.replace(/,/g, "");
    }
  }

  const num = Number(str);
  return Number.isFinite(num) ? num : null;
}

export function normalizeMarginSource(
  raw: unknown,
  fallback: MarginSource = "real"
): MarginSource {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (!s || s === "-") return fallback;

  if (
    s.includes("trial") ||
    s === "voucher" ||
    s === "bonus" ||
    s.includes("bonus 100") ||
    s === "free"
  ) {
    return "trial_fund";
  }
  if (
    s.includes("loss") ||
    s.includes("rebate") ||
    s.includes("deduct") ||
    s.includes("cover") ||
    s.includes("potong")
  ) {
    return "loss_rebate";
  }
  if (s.includes("fee")) {
    return "fee_rebate";
  }
  if (s.includes("mix") || s.includes("campur")) {
    return "mixed";
  }
  if (s.includes("real") || s.includes("asli") || s.includes("cash")) {
    return "real";
  }
  return fallback;
}

export function normalizeSideValue(raw: unknown): TradeSide {
  const s = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (
    s.includes("close short") ||
    s.includes("open short") ||
    s === "short" ||
    s === "s" ||
    s === "sell" ||
    s === "jual"
  ) {
    return "short";
  }
  return "long";
}

function parseDateFlexible(raw: unknown): {
  iso: string;
  hasExplicitTime: boolean;
} {
  const str = String(raw ?? "").trim();
  if (!str || str === "-" || str === "--" || str.toLowerCase() === "now") {
    return { iso: new Date().toISOString(), hasExplicitTime: false };
  }
  if (/^\d{10}$/.test(str)) {
    return {
      iso: new Date(Number(str) * 1000).toISOString(),
      hasExplicitTime: true,
    };
  }
  if (/^\d{13}$/.test(str)) {
    return {
      iso: new Date(Number(str)).toISOString(),
      hasExplicitTime: true,
    };
  }
  // Support YYYY-MM-DD HH:mm(:ss) or YYYY/MM/DD HH:mm(:ss) explicitly in local time
  const ymd = str.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (ymd) {
    const [, y, m, d, hh, mm, ss] = ymd;
    const candidate = new Date(
      Number(y),
      Number(m) - 1,
      Number(d),
      hh ? Number(hh) : 0,
      mm ? Number(mm) : 0,
      ss ? Number(ss) : 0
    );
    if (!Number.isNaN(candidate.getTime())) {
      return { iso: candidate.toISOString(), hasExplicitTime: true };
    }
  }

  // Support DD/MM/YYYY HH:mm(:ss)
  const dmy = str.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?$/
  );
  if (dmy) {
    const [, d, m, y, t] = dmy;
    const candidate = new Date(
      `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T${t || "00:00:00"}`
    );
    if (!Number.isNaN(candidate.getTime())) {
      return { iso: candidate.toISOString(), hasExplicitTime: true };
    }
  }
  // Support MM-DD HH:mm (current year screenshot without year)
  const mdOnly = str.match(/^(\d{2})-(\d{2})\s+(\d{2}:\d{2}(?::\d{2})?)$/);
  if (mdOnly) {
    const year = new Date().getFullYear();
    const candidate = new Date(
      `${year}-${mdOnly[1]}-${mdOnly[2]}T${mdOnly[3]}`
    );
    if (!Number.isNaN(candidate.getTime())) {
      return { iso: candidate.toISOString(), hasExplicitTime: true };
    }
  }

  const parsed = new Date(str.replace(/\//g, "-"));
  if (!Number.isNaN(parsed.getTime())) {
    return { iso: parsed.toISOString(), hasExplicitTime: true };
  }
  return { iso: new Date().toISOString(), hasExplicitTime: false };
}

/**
 * Deterministic fingerprint for anti-redundancy across paste batches & database.
 */
export function buildCanonicalFingerprint(params: {
  exchangeId: string;
  symbol: string;
  side: TradeSide;
  grossPnl: number;
  entryPrice: number | null;
  exitPrice: number | null;
  closedAt: string;
  hasExplicitTime: boolean;
  explicitOrderId?: string | null;
}): string {
  const ex = params.exchangeId.toLowerCase().trim();
  const sym = normalizePairSymbol(params.symbol);
  if (params.explicitOrderId) {
    return `fp_${ex}_ord_${params.explicitOrderId.trim().toLowerCase()}`;
  }

  const pnlRounded = (Math.round(params.grossPnl * 100) / 100).toFixed(2);
  const entryKey = params.entryPrice
    ? Number(params.entryPrice).toPrecision(6)
    : "na";
  const exitKey = params.exitPrice
    ? Number(params.exitPrice).toPrecision(6)
    : "na";
  const timeKey = params.hasExplicitTime
    ? params.closedAt.slice(0, 16) // YYYY-MM-DDTHH:MM bucket
    : "notime";

  return `fp_${ex}_${sym}_${params.side}_${pnlRounded}_${entryKey}_${exitKey}_${timeKey}`;
}

function extractExplicitOrderId(noteOrId: string | null): string | null {
  if (!noteOrId) return null;
  const trimmed = noteOrId.trim();
  if (!trimmed || trimmed === "-") return null;
  const match = trimmed.match(/(?:ord(?:er)?[#_:\s-]*)([a-zA-Z0-9_-]{6,})/i);
  if (match) return match[1];
  // Pure numeric/alphanumeric ID token >= 8 chars without spaces
  if (/^[a-zA-Z0-9_-]{8,36}$/.test(trimmed) && /\d{4,}/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Mode 1: Pipe-separated canonical lines (`CEX | PAIR | SIDE | LEV | GROSS_PNL | FEE | MARGIN | COVER | ENTRY | EXIT | TIME | NOTE`)
 * Also handles shorter pipe formats like `CEX | PAIR | SIDE | PNL | MARGIN`!
 */
function parsePipeLines(
  lines: string[],
  defaultExchangeId: string,
  defaultMarginSource: MarginSource
): Omit<
  SmartPasteRow,
  "selected" | "dedupeStatus" | "dedupeReason" | "matchedAccountId"
>[] {
  const rows: Omit<
    SmartPasteRow,
    "selected" | "dedupeStatus" | "dedupeReason" | "matchedAccountId"
  >[] = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line) continue;

    // Strip leading markdown list bullets ("1. ", "- ", "* ")
    line = line.replace(/^(?:\d+\.\s+|[-*•]\s+)/, "").trim();
    // Strip leading/trailing markdown table pipes
    if (line.startsWith("|")) line = line.slice(1);
    if (line.endsWith("|")) line = line.slice(0, -1);

    const cols = line.split("|").map((c) => c.trim());
    if (cols.length < 3) continue;

    // Skip markdown divider rows `---|---|---` or header rows
    if (cols.every((c) => /^[-:\s]+$/.test(c))) continue;
    const firstLower = cols[0].toLowerCase();
    const secondLower = (cols[1] || "").toLowerCase();
    if (
      (firstLower === "cex" ||
        firstLower === "exchange" ||
        firstLower === "sumber") &&
      (secondLower.includes("pair") || secondLower.includes("symbol"))
    ) {
      continue;
    }
    if (firstLower === "pair" || firstLower === "symbol") {
      continue;
    }

    // Detect if col[0] is already a PAIR (user omitted CEX column) vs CEX name
    const col0LooksLikePair =
      /USDT|USDC|\/|PERP/i.test(cols[0]) &&
      !KNOWN_CEX_ALIASES[cols[0].toLowerCase()];

    const shifted = col0LooksLikePair ? [defaultExchangeId, ...cols] : cols;

    // Canonical order:
    // [0]=CEX, [1]=PAIR, [2]=SIDE, [3]=LEV, [4]=GROSS_PNL, [5]=FEE, [6]=MARGIN_TYPE, [7]=COVER_PCT, [8]=ENTRY, [9]=EXIT, [10]=TIME, [11]=NOTE
    // Short 5-col fallback:
    // [0]=CEX, [1]=PAIR, [2]=SIDE, [3]=GROSS_PNL, [4]=MARGIN_TYPE, [5]=NOTE
    const isShortForm =
      shifted.length <= 6 &&
      (shifted[4] === undefined ||
        Number.isNaN(Number(shifted[4].replace(/[$,%xX+-]/g, ""))) ||
        /real|trial|voucher|bonus|rebate|mix/i.test(shifted[4] || ""));

    const { exchangeId, exchangeName } = normalizeExchangeSlug(
      shifted[0],
      defaultExchangeId
    );
    const symbol = normalizePairSymbol(shifted[1]);
    const side = normalizeSideValue(shifted[2]);

    let leverage = 10;
    let grossPnl = 0;
    let feeTotal = 0;
    let marginSource: MarginSource = defaultMarginSource;
    let coverageInput: number | null = null;
    let entryPrice: number | null = null;
    let exitPrice: number | null = null;
    let timeRaw: unknown = null;
    let noteRaw: string | null = null;

    if (isShortForm) {
      grossPnl = parseSmartNumber(shifted[3]) ?? 0;
      marginSource = normalizeMarginSource(shifted[4], defaultMarginSource);
      noteRaw = shifted[5] ? shifted[5] : null;
    } else {
      leverage = Math.max(1, parseSmartNumber(shifted[3]) ?? 10);
      grossPnl = parseSmartNumber(shifted[4]) ?? 0;
      feeTotal = Math.abs(parseSmartNumber(shifted[5]) ?? 0);
      marginSource = normalizeMarginSource(shifted[6], defaultMarginSource);
      coverageInput = parseSmartNumber(shifted[7]);
      entryPrice = parseSmartNumber(shifted[8]);
      exitPrice = parseSmartNumber(shifted[9]);
      timeRaw = shifted[10];
      noteRaw =
        shifted.length > 11 ? shifted.slice(11).join(" | ").trim() : null;
    }

    const voucherCoveragePct =
      marginSource === "trial_fund"
        ? 100
        : marginSource === "real"
          ? 0
          : coverageInput !== null
            ? Math.min(100, Math.max(0, coverageInput))
            : 50;

    const dual = calculateDualPnl({
      grossPnl,
      feeTotal,
      marginSource,
      voucherCoveragePct,
    });

    const { iso, hasExplicitTime } = parseDateFlexible(timeRaw);
    const cleanNote =
      noteRaw && noteRaw !== "-" && noteRaw !== "--" ? noteRaw : null;
    const explicitOrderId = extractExplicitOrderId(cleanNote);

    const fingerprint = buildCanonicalFingerprint({
      exchangeId,
      symbol,
      side,
      grossPnl,
      entryPrice,
      exitPrice,
      closedAt: iso,
      hasExplicitTime,
      explicitOrderId,
    });

    rows.push({
      tempId: `pipe_${i}_${Date.now()}`,
      exchangeId,
      exchangeName,
      symbol,
      side,
      leverage,
      entryPrice,
      exitPrice,
      quantity: null,
      grossPnl,
      feeTotal,
      marginSource,
      voucherCoveragePct,
      rawNetPnl: dual.rawNetPnl,
      voucherAbsorbedLoss: dual.voucherAbsorbedLoss,
      realNetPnl: dual.realNetPnl,
      openedAt: iso,
      closedAt: iso,
      hasExplicitTime,
      notes: cleanNote,
      externalTradeId: fingerprint,
      fingerprint,
    });
  }

  return rows;
}

/**
 * Mode 2: Tab/Comma/Semicolon Delimited Table (copied directly from CEX web table or CSV)
 */
function parseDelimitedTable(
  text: string,
  defaultExchangeId: string,
  defaultMarginSource: MarginSource
): Omit<
  SmartPasteRow,
  "selected" | "dedupeStatus" | "dedupeReason" | "matchedAccountId"
>[] {
  const parsed = Papa.parse<Record<string, unknown>>(text.trim(), {
    header: true,
    skipEmptyLines: true,
  });

  if (!parsed.data || parsed.data.length === 0) return [];

  const rows: Omit<
    SmartPasteRow,
    "selected" | "dedupeStatus" | "dedupeReason" | "matchedAccountId"
  >[] = [];

  const pick = (row: Record<string, unknown>, keys: string[]): unknown => {
    const rowKeys = Object.keys(row);
    for (const candidate of keys) {
      const target = candidate.toLowerCase();
      for (const rk of rowKeys) {
        const norm = rk.trim().toLowerCase();
        if (norm === target || norm.includes(target)) {
          const val = row[rk];
          if (val !== undefined && val !== null && String(val).trim() !== "") {
            return val;
          }
        }
      }
    }
    return undefined;
  };

  for (let i = 0; i < parsed.data.length; i++) {
    const r = parsed.data[i];
    const rawSym = pick(r, [
      "symbol",
      "pair",
      "contracts",
      "contract",
      "instrument",
      "market",
      "futures",
    ]);
    const rawPnl = pick(r, [
      "closed p&l",
      "closed pnl",
      "realized pnl",
      "realized profit",
      "closing pnl",
      "gross_pnl",
      "pnl",
      "profit",
    ]);

    const pnlVal = parseSmartNumber(rawPnl);
    if (!rawSym && pnlVal === null) continue;

    const rawCex = pick(r, ["cex", "exchange", "platform", "source"]);
    const { exchangeId, exchangeName } = normalizeExchangeSlug(
      rawCex,
      defaultExchangeId
    );
    const symbol = normalizePairSymbol(rawSym);
    const side = normalizeSideValue(
      pick(r, ["position side", "direction", "trade side", "side", "type"])
    );
    const leverage = Math.max(
      1,
      parseSmartNumber(pick(r, ["leverage", "lev"])) ?? 10
    );
    const grossPnl = pnlVal ?? 0;
    const feeTotal = Math.abs(
      parseSmartNumber(
        pick(r, ["trading fee", "fee", "commission", "close fee"])
      ) ?? 0
    );
    const entryPrice = parseSmartNumber(
      pick(r, ["entry price", "avg entry", "open price", "entry"])
    );
    const exitPrice = parseSmartNumber(
      pick(r, ["exit price", "avg exit", "close price", "exit", "fill price"])
    );
    const quantity = parseSmartNumber(
      pick(r, ["closed qty", "qty", "quantity", "size", "amount"])
    );
    const timeField = pick(r, [
      "trade time",
      "closed time",
      "close time",
      "update time",
      "date(utc)",
      "time",
      "date",
    ]);
    const { iso, hasExplicitTime } = parseDateFlexible(timeField);

    const remarkStr = String(
      pick(r, ["margin_type", "margin", "voucher", "bonus", "remark", "note"]) ??
        ""
    );
    const marginSource = normalizeMarginSource(remarkStr, defaultMarginSource);
    const voucherCoveragePct =
      marginSource === "trial_fund"
        ? 100
        : marginSource === "real"
          ? 0
          : parseSmartNumber(pick(r, ["cover", "coverage"])) ?? 50;

    const rawOrderId = pick(r, ["order id", "trade id", "position id", "id"]);
    const explicitOrderId = rawOrderId ? String(rawOrderId).trim() : null;

    const dual = calculateDualPnl({
      grossPnl,
      feeTotal,
      marginSource,
      voucherCoveragePct,
    });

    const fingerprint = buildCanonicalFingerprint({
      exchangeId,
      symbol,
      side,
      grossPnl,
      entryPrice,
      exitPrice,
      closedAt: iso,
      hasExplicitTime,
      explicitOrderId,
    });

    rows.push({
      tempId: `tbl_${i}_${Date.now()}`,
      exchangeId,
      exchangeName,
      symbol,
      side,
      leverage,
      entryPrice,
      exitPrice,
      quantity,
      grossPnl,
      feeTotal,
      marginSource,
      voucherCoveragePct,
      rawNetPnl: dual.rawNetPnl,
      voucherAbsorbedLoss: dual.voucherAbsorbedLoss,
      realNetPnl: dual.realNetPnl,
      openedAt: iso,
      closedAt: iso,
      hasExplicitTime,
      notes: remarkStr || null,
      externalTradeId: fingerprint,
      fingerprint,
    });
  }

  return rows;
}

/**
 * Mode 3: Raw Freeform CEX App/Web Copy-Paste Blocks
 * Handles blocks copied directly from Bybit/Binance/Gate.io/WEEX UI cards!
 */
function parseFreeformBlocks(
  text: string,
  defaultExchangeId: string,
  defaultMarginSource: MarginSource
): Omit<
  SmartPasteRow,
  "selected" | "dedupeStatus" | "dedupeReason" | "matchedAccountId"
>[] {
  // Split blocks either by blank lines or whenever a new Pair header line starts
  const rawBlocks = text
    .trim()
    .split(/\n\s*\n+|(?=\n[A-Z0-9]{2,12}\/?USDT\b)/gi)
    .map((b) => b.trim())
    .filter(Boolean);

  const rows: Omit<
    SmartPasteRow,
    "selected" | "dedupeStatus" | "dedupeReason" | "matchedAccountId"
  >[] = [];

  for (let i = 0; i < rawBlocks.length; i++) {
    const block = rawBlocks[i];
    const pairMatch = block.match(/\b([A-Z0-9]{2,12}\s*\/?\s*USDT)\b/i);
    if (!pairMatch) continue;

    // Look for PnL value
    const labeledPnl = block.match(
      /(?:Closed\s*P&L|Closed\s*PnL|Realized\s*PnL|PnL|Profit|ROI)[^\d+-]*([+-]?\s*\$?\d+(?:[.,]\d+)?)/i
    );
    const signedUsdt = block.match(
      /([+-]\s*\$?\d+(?:[.,]\d+)?)\s*(?:USDT|USD)\b/i
    );
    const pnlVal = parseSmartNumber(labeledPnl?.[1] ?? signedUsdt?.[1]);
    if (pnlVal === null) continue;

    // Exchange detection inside block
    const cexMatch = block.match(
      /\b(bybit|binance|gate\.?io|weex|bitget|mexc|okx|bingx|bitunix|zoomex|kucoin|htx)\b/i
    );
    const { exchangeId, exchangeName } = normalizeExchangeSlug(
      cexMatch?.[1],
      defaultExchangeId
    );

    const symbol = normalizePairSymbol(pairMatch[1]);
    const side: TradeSide = /\b(close\s*short|open\s*short|short|sell)\b/i.test(
      block
    )
      ? "short"
      : "long";
    const levMatch = block.match(/\b(\d{1,3})\s*[xX]\b/);
    const leverage = levMatch ? Math.max(1, Number(levMatch[1])) : 10;

    const entryMatch = block.match(
      /(?:Entry|Open)\s*(?:Price)?[^\d]*(\d+(?:[.,]\d+)?)/i
    );
    const exitMatch = block.match(
      /(?:Exit|Close)\s*(?:Price)?[^\d]*(\d+(?:[.,]\d+)?)/i
    );
    const feeMatch = block.match(/(?:Fee|Commission)[^\d]*(\d+(?:[.,]\d+)?)/i);
    const timeMatch = block.match(
      /(\d{4}[-/]\d{2}[-/]\d{2}\s+\d{2}:\d{2}(?::\d{2})?)/
    );

    const entryPrice = parseSmartNumber(entryMatch?.[1]);
    const exitPrice = parseSmartNumber(exitMatch?.[1]);
    const feeTotal = Math.abs(parseSmartNumber(feeMatch?.[1]) ?? 0);
    const { iso, hasExplicitTime } = parseDateFlexible(timeMatch?.[1]);

    const marginSource: MarginSource =
      /\b(trial\s*fund|voucher|bonus)\b/i.test(block)
        ? "trial_fund"
        : /\b(rebate|loss\s*cover|deduction)\b/i.test(block)
          ? "loss_rebate"
          : defaultMarginSource;

    const voucherCoveragePct =
      marginSource === "trial_fund" ? 100 : marginSource === "real" ? 0 : 50;

    const dual = calculateDualPnl({
      grossPnl: pnlVal,
      feeTotal,
      marginSource,
      voucherCoveragePct,
    });

    const fingerprint = buildCanonicalFingerprint({
      exchangeId,
      symbol,
      side,
      grossPnl: pnlVal,
      entryPrice,
      exitPrice,
      closedAt: iso,
      hasExplicitTime,
    });

    rows.push({
      tempId: `free_${i}_${Date.now()}`,
      exchangeId,
      exchangeName,
      symbol,
      side,
      leverage,
      entryPrice,
      exitPrice,
      quantity: null,
      grossPnl: pnlVal,
      feeTotal,
      marginSource,
      voucherCoveragePct,
      rawNetPnl: dual.rawNetPnl,
      voucherAbsorbedLoss: dual.voucherAbsorbedLoss,
      realNetPnl: dual.realNetPnl,
      openedAt: iso,
      closedAt: iso,
      hasExplicitTime,
      notes: null,
      externalTradeId: fingerprint,
      fingerprint,
    });
  }

  return rows;
}

/**
 * Unified entry point: Auto-converts Canonical Pipe Multi-Paste, TSV/CSV tables, or Freeform CEX text,
 * then runs 3-Layer Anti-Redundancy against both the batch itself and existing DB trades.
 */
export function parseAndDeduplicateSmartPaste(params: {
  rawText: string;
  defaultExchangeId: string;
  defaultMarginSource: MarginSource;
  existingAccounts: CexAccount[];
  existingTrades: Trade[];
}): SmartPasteRow[] {
  const {
    rawText,
    defaultExchangeId,
    defaultMarginSource,
    existingAccounts,
    existingTrades,
  } = params;

  // Strip optional markdown code fences ```text ... ```
  const cleanedText = rawText
    .replace(/^```[a-zA-Z]*\s*/gm, "")
    .replace(/```$/gm, "")
    .trim();

  if (!cleanedText) return [];

  const nonEmptyLines = cleanedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const pipeLineCount = nonEmptyLines.filter((l) => l.includes("|")).length;

  let extracted: Omit<
    SmartPasteRow,
    "selected" | "dedupeStatus" | "dedupeReason" | "matchedAccountId"
  >[] = [];

  if (pipeLineCount > 0) {
    extracted = parsePipeLines(
      nonEmptyLines,
      defaultExchangeId,
      defaultMarginSource
    );
  }

  if (extracted.length === 0 && /[\t,;]/.test(cleanedText)) {
    extracted = parseDelimitedTable(
      cleanedText,
      defaultExchangeId,
      defaultMarginSource
    );
  }

  if (extracted.length === 0) {
    extracted = parseFreeformBlocks(
      cleanedText,
      defaultExchangeId,
      defaultMarginSource
    );
  }

  // Build lookup maps for existing CEX accounts & existing DB trades
  const accountById = new Map(existingAccounts.map((a) => [a.id, a]));
  const accountByExchange = new Map<string, CexAccount>();
  for (const acc of existingAccounts) {
    // Prefer first matching account per exchange_id
    if (!accountByExchange.has(acc.exchange_id.toLowerCase())) {
      accountByExchange.set(acc.exchange_id.toLowerCase(), acc);
    }
  }

  const dbExternalIds = new Set<string>();
  for (const t of existingTrades) {
    if (t.external_trade_id) {
      dbExternalIds.add(t.external_trade_id);
    }
  }

  const seenBatchFingerprints = new Set<string>();

  return extracted.map((row) => {
    const matchedAcc = accountByExchange.get(row.exchangeId.toLowerCase()) ?? null;

    // Layer 1: In-batch duplicate check
    if (seenBatchFingerprints.has(row.fingerprint)) {
      return {
        ...row,
        matchedAccountId: matchedAcc?.id ?? null,
        dedupeStatus: "duplicate_batch",
        dedupeReason: "Duplikat di dalam teks paste yang sama",
        selected: false,
      };
    }
    seenBatchFingerprints.add(row.fingerprint);

    // Layer 2: Exact fingerprint check against DB
    if (dbExternalIds.has(row.externalTradeId)) {
      return {
        ...row,
        matchedAccountId: matchedAcc?.id ?? null,
        dedupeStatus: "duplicate_db",
        dedupeReason: "Sudah tersimpan sebelumnya di database",
        selected: false,
      };
    }

    // Layer 3: Semantic / Fuzzy match against existing DB trades (catches manual vs paste overlap!)
    const rowTimeMs = new Date(row.closedAt).getTime();
    const semanticMatch = existingTrades.find((dbTrade) => {
      const dbAcc = accountById.get(dbTrade.account_id);
      const dbExId = dbAcc?.exchange_id?.toLowerCase() ?? "";
      if (dbExId !== row.exchangeId.toLowerCase()) return false;
      if (normalizePairSymbol(dbTrade.symbol) !== row.symbol) return false;
      if (dbTrade.side !== row.side) return false;

      const pnlDiff = Math.abs(Number(dbTrade.gross_pnl) - row.grossPnl);
      if (pnlDiff > 0.02) return false;

      // Check entry & exit price match if both exist
      if (
        row.entryPrice &&
        dbTrade.entry_price &&
        Math.abs(Number(dbTrade.entry_price) - row.entryPrice) > 0.01
      ) {
        return false;
      }

      if (row.hasExplicitTime) {
        const dbTimeMs = new Date(
          dbTrade.closed_at || dbTrade.opened_at
        ).getTime();
        // Within 3 minutes window
        return Math.abs(dbTimeMs - rowTimeMs) <= 3 * 60 * 1000;
      }

      // If screenshot had no timestamp, match if entry/exit prices match or created today with identical PnL
      if (row.entryPrice && row.exitPrice && dbTrade.entry_price && dbTrade.exit_price) {
        return (
          Math.abs(Number(dbTrade.exit_price) - row.exitPrice) <= 0.01
        );
      }

      return false;
    });

    if (semanticMatch) {
      return {
        ...row,
        matchedAccountId: matchedAcc?.id ?? null,
        dedupeStatus: "duplicate_db",
        dedupeReason: "Identik dengan trade yang sudah ada di jurnal",
        selected: false,
      };
    }

    return {
      ...row,
      matchedAccountId: matchedAcc?.id ?? null,
      dedupeStatus: "new",
      dedupeReason: null,
      selected: true,
    };
  });
}

/**
 * Generates the standardized copy-paste prompt for ChatGPT / Gemini / Claude
 * so the user can send 1 or many CEX screenshots and receive non-redundant multi-paste lines.
 */
export function buildAiScreenshotPrompt(accounts: CexAccount[]): string {
  const knownSlugs = Array.from(
    new Set([
      ...accounts.map((a) => a.exchange_id.toLowerCase()),
      "bybit",
      "binance",
      "gateio",
      "weex",
      "bitget",
      "mexc",
    ])
  ).join(", ");

  return `Kamu adalah asisten ekstraksi data jurnal trading crypto presisi tinggi.
Ekstrak SELURUH posisi/histori closed trade dari screenshot yang saya kirimkan menjadi baris teks multi-paste dengan format baku 12 kolom dipisahkan tanda pipa (|):

CEX | PAIR | SIDE | LEV | GROSS_PNL | FEE | MARGIN_TYPE | COVER_PCT | ENTRY | EXIT | TIME | NOTE

Aturan wajib:
1. CEX: gunakan slug huruf kecil (${knownSlugs}). Jika tidak terlihat di gambar, ikuti keterangan chat saya.
2. PAIR: format BASE/USDT (contoh: BTC/USDT, ETH/USDT, SOL/USDT).
3. SIDE: tulis LONG atau SHORT (hati-hati: "Close Long" berarti posisi awalnya LONG; "Close Short" berarti SHORT).
4. LEV: angka leverage tanpa huruf x (contoh: 20). Jika tidak terlihat tulis 10.
5. GROSS_PNL: angka profit/loss dalam USDT gunakan titik desimal (contoh: +45.20 atau -25.00).
6. FEE: angka fee positif (contoh: 0.65). Jika tidak terlihat di screenshot tulis 0.
7. MARGIN_TYPE: pilih salah satu:
   - real (jika margin uang asli normal)
   - trial_fund (jika memakai Trial Fund / Bonus Voucher 100% / tertulis Bonus)
   - loss_rebate (jika memakai voucher potongan loss sebagian %)
   - fee_rebate (jika voucher potongan fee)
   - mixed (jika gabungan uang asli + voucher)
8. COVER_PCT: tulis 100 untuk trial_fund, 0 untuk real, atau angka % cover (misal 50) untuk loss_rebate/mixed.
9. ENTRY & EXIT: harga entry dan close/exit (angka saja tanpa koma ribuan, atau tulis - jika tidak ada).
10. TIME: format YYYY-MM-DD HH:mm (jika tahun tidak tampil gunakan ${new Date().getFullYear()}, jika jam tidak ada sama sekali tulis -).
11. NOTE: isi Order ID jika terlihat (misal ORD#12345678) atau catatan singkat, atau tulis -.
12. ANTI-REDUNDAN: Jika saya mengirim beberapa screenshot yang saling tumpang-tindih (trade yang sama muncul dua kali), WAJIB gabungkan dan tulis HANYA 1 KALI!

Keluarkan HANYA blok kode berisi baris-baris data (tanpa header, tanpa penjelasan tambahan). Contoh output:
\`\`\`text
weex | BTC/USDT | LONG | 20 | -30.00 | 0 | trial_fund | 100 | 95400 | 94100 | 2026-12-14 09:15 | Bonus 50 USDT
bybit | SOL/USDT | SHORT | 25 | +64.50 | 1.10 | real | 0 | 228.40 | 219.80 | 2026-12-14 10:02 | -
gateio | ETH/USDT | LONG | 50 | +42.10 | 0.80 | trial_fund | 100 | 3510 | 3568 | 2026-12-14 10:10 | Cuan voucher cair
\`\`\``;
}
