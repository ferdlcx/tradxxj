import type {
  Cashflow,
  CexAccount,
  DashboardAnalytics,
  EquityPoint,
  ExchangeSummary,
  MarginSource,
  Trade,
  TradeSide,
  Voucher,
} from "./types";

function round4(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 10000) / 10000;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function estimateGrossPnlFromPrices(params: {
  side: TradeSide;
  entryPrice?: number | null;
  exitPrice?: number | null;
  quantity?: number | null;
  marginTotal?: number | null;
  leverage?: number | null;
}): number | null {
  const { side, entryPrice, exitPrice, quantity, marginTotal, leverage } = params;
  if (!entryPrice || !exitPrice || entryPrice <= 0 || exitPrice <= 0) {
    return null;
  }

  const direction = side === "long" ? 1 : -1;

  if (quantity && quantity > 0) {
    return round4((exitPrice - entryPrice) * quantity * direction);
  }

  if (marginTotal && marginTotal > 0 && leverage && leverage > 0) {
    const notional = marginTotal * leverage;
    const pctMove = ((exitPrice - entryPrice) / entryPrice) * direction;
    return round4(notional * pctMove);
  }

  return null;
}

export interface DualPnlInput {
  grossPnl: number;
  feeTotal: number;
  marginSource: MarginSource;
  marginReal?: number;
  marginVoucher?: number;
  voucherCoveragePct?: number;
  profitWithdrawable?: boolean;
  isManualOverride?: boolean;
  manualRealNetPnl?: number | null;
}

export interface DualPnlResult {
  rawNetPnl: number;
  voucherAbsorbedLoss: number;
  realNetPnl: number;
}

/**
 * Computes both:
 * 1) `rawNetPnl`: Pure trading skill PnL (grossPnl - feeTotal) regardless of margin source.
 * 2) `realNetPnl`: Actual out-of-pocket wallet cashflow impact after applying CEX voucher rules.
 */
export function calculateDualPnl(input: DualPnlInput): DualPnlResult {
  const grossPnl = Number.isFinite(input.grossPnl) ? input.grossPnl : 0;
  const feeTotal = Math.max(0, Number.isFinite(input.feeTotal) ? input.feeTotal : 0);
  const marginReal = Math.max(0, input.marginReal ?? 0);
  const marginVoucher = Math.max(0, input.marginVoucher ?? 0);
  const profitWithdrawable = input.profitWithdrawable ?? true;

  const rawNetPnl = round4(grossPnl - feeTotal);

  if (
    input.isManualOverride &&
    input.manualRealNetPnl !== undefined &&
    input.manualRealNetPnl !== null &&
    Number.isFinite(input.manualRealNetPnl)
  ) {
    const realNetPnl = round4(input.manualRealNetPnl);
    const voucherAbsorbedLoss = round4(Math.max(0, realNetPnl - rawNetPnl));
    return { rawNetPnl, voucherAbsorbedLoss, realNetPnl };
  }

  switch (input.marginSource) {
    case "real": {
      return {
        rawNetPnl,
        voucherAbsorbedLoss: 0,
        realNetPnl: rawNetPnl,
      };
    }

    case "trial_fund": {
      if (rawNetPnl < 0) {
        const absLoss = Math.abs(rawNetPnl);
        // Pure trial fund (real margin = 0) absorbs 100% of negative PnL so real wallet loss is $0.
        // If real margin was also posted, cap absorbed loss to voucher margin when specified.
        const absorbed =
          marginReal === 0 || marginVoucher === 0
            ? absLoss
            : Math.min(absLoss, marginVoucher);
        return {
          rawNetPnl,
          voucherAbsorbedLoss: round4(absorbed),
          realNetPnl: round4(rawNetPnl + absorbed),
        };
      }
      return {
        rawNetPnl,
        voucherAbsorbedLoss: 0,
        realNetPnl: profitWithdrawable ? rawNetPnl : 0,
      };
    }

    case "loss_rebate": {
      const pct = clamp(input.voucherCoveragePct ?? 50, 0, 100) / 100;
      if (rawNetPnl < 0) {
        const absLoss = Math.abs(rawNetPnl);
        const uncapped = absLoss * pct;
        const absorbed =
          marginVoucher > 0 ? Math.min(uncapped, marginVoucher) : uncapped;
        return {
          rawNetPnl,
          voucherAbsorbedLoss: round4(absorbed),
          realNetPnl: round4(rawNetPnl + absorbed),
        };
      }
      return {
        rawNetPnl,
        voucherAbsorbedLoss: 0,
        realNetPnl: rawNetPnl,
      };
    }

    case "fee_rebate": {
      const pct = clamp(input.voucherCoveragePct ?? 100, 0, 100) / 100;
      const uncappedFeeCover = feeTotal * pct;
      const absorbed =
        marginVoucher > 0
          ? Math.min(uncappedFeeCover, marginVoucher)
          : uncappedFeeCover;
      return {
        rawNetPnl,
        voucherAbsorbedLoss: round4(absorbed),
        realNetPnl: round4(rawNetPnl + absorbed),
      };
    }

    case "mixed": {
      const totalMargin = marginReal + marginVoucher;
      const fallbackPct =
        totalMargin > 0 ? (marginVoucher / totalMargin) * 100 : 50;
      const rawPct =
        input.voucherCoveragePct && input.voucherCoveragePct > 0
          ? input.voucherCoveragePct
          : fallbackPct;
      const pct = clamp(rawPct, 0, 100) / 100;

      if (rawNetPnl < 0) {
        const absLoss = Math.abs(rawNetPnl);
        const uncapped = absLoss * pct;
        const absorbed =
          marginVoucher > 0 ? Math.min(uncapped, marginVoucher) : uncapped;
        return {
          rawNetPnl,
          voucherAbsorbedLoss: round4(absorbed),
          realNetPnl: round4(rawNetPnl + absorbed),
        };
      }
      return {
        rawNetPnl,
        voucherAbsorbedLoss: 0,
        realNetPnl: profitWithdrawable ? rawNetPnl : 0,
      };
    }
  }
}

function computeSeriesDrawdown(pnlValues: number[]): number {
  let cumulative = 0;
  let peak = 0;
  let maxDd = 0;
  for (let i = 0; i < pnlValues.length; i++) {
    cumulative += pnlValues[i];
    if (cumulative > peak) peak = cumulative;
    const dd = peak - cumulative;
    if (dd > maxDd) maxDd = dd;
  }
  return round4(maxDd);
}

function computeProfitFactor(values: number[]): number {
  let grossProfit = 0;
  let grossLoss = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v > 0) grossProfit += v;
    else if (v < 0) grossLoss += Math.abs(v);
  }
  if (grossLoss === 0) return grossProfit > 0 ? 99.99 : 0;
  return Math.round((grossProfit / grossLoss) * 100) / 100;
}

export function computeDashboardAnalytics(params: {
  trades: Trade[];
  accounts: CexAccount[];
  vouchers: Voucher[];
  cashflows: Cashflow[];
  filterAccountId?: string;
}): DashboardAnalytics {
  const { trades, accounts, vouchers, cashflows, filterAccountId } = params;

  const filteredAccounts =
    filterAccountId && filterAccountId !== "all"
      ? accounts.filter((a) => a.id === filterAccountId)
      : accounts;

  const filteredTrades =
    filterAccountId && filterAccountId !== "all"
      ? trades.filter((t) => t.account_id === filterAccountId)
      : trades;

  const filteredVouchers =
    filterAccountId && filterAccountId !== "all"
      ? vouchers.filter((v) => v.account_id === filterAccountId)
      : vouchers;

  const filteredCashflows =
    filterAccountId && filterAccountId !== "all"
      ? cashflows.filter((c) => c.account_id === filterAccountId)
      : cashflows;

  const closedTrades = filteredTrades.filter((t) => t.status === "closed");
  const openTradesCount = filteredTrades.length - closedTrades.length;

  // Sort closed trades chronologically for equity curve & drawdown
  const chronological = [...closedTrades].sort((a, b) => {
    const ta = new Date(a.closed_at || a.opened_at).getTime();
    const tb = new Date(b.closed_at || b.opened_at).getTime();
    return ta - tb;
  });

  let totalRealNetPnl = 0;
  let totalRawNetPnl = 0;
  let realProfitFromVouchers = 0;
  let totalLossSavedByVouchers = 0;

  let realWins = 0;
  let skillWins = 0;
  let skillWinSum = 0;
  let skillLossSum = 0;
  let skillLossCount = 0;

  const realSeries: number[] = [];
  const rawSeries: number[] = [];
  const dailyMap = new Map<string, { dailyReal: number; dailyRaw: number }>();

  const perAccountTrades = new Map<string, Trade[]>();

  for (let i = 0; i < chronological.length; i++) {
    const t = chronological[i];
    const realPnl = Number(t.real_net_pnl) || 0;
    const rawPnl = Number(t.raw_net_pnl) || 0;
    const saved = Number(t.voucher_absorbed_loss) || 0;

    totalRealNetPnl += realPnl;
    totalRawNetPnl += rawPnl;
    totalLossSavedByVouchers += saved;

    if (t.margin_source !== "real" && realPnl > 0) {
      realProfitFromVouchers += realPnl;
    }

    if (realPnl > 0) realWins++;
    if (rawPnl > 0) {
      skillWins++;
      skillWinSum += rawPnl;
    } else if (rawPnl < 0) {
      skillLossSum += Math.abs(rawPnl);
      skillLossCount++;
    }

    realSeries.push(realPnl);
    rawSeries.push(rawPnl);

    const dateKey = (t.closed_at || t.opened_at).slice(0, 10);
    const prev = dailyMap.get(dateKey) ?? { dailyReal: 0, dailyRaw: 0 };
    prev.dailyReal += realPnl;
    prev.dailyRaw += rawPnl;
    dailyMap.set(dateKey, prev);

    const accList = perAccountTrades.get(t.account_id) ?? [];
    accList.push(t);
    perAccountTrades.set(t.account_id, accList);
  }

  // Equity curve points
  const equityCurve: EquityPoint[] = [];
  let runningReal = 0;
  let runningRaw = 0;
  const sortedDates = Array.from(dailyMap.keys()).sort();
  for (let i = 0; i < sortedDates.length; i++) {
    const d = sortedDates[i];
    const entry = dailyMap.get(d)!;
    runningReal = round4(runningReal + entry.dailyReal);
    runningRaw = round4(runningRaw + entry.dailyRaw);
    equityCurve.push({
      date: d,
      label: d.slice(5),
      realCumulative: runningReal,
      rawCumulative: runningRaw,
      dailyReal: round4(entry.dailyReal),
      dailyRaw: round4(entry.dailyRaw),
    });
  }

  // Active voucher balance & expiring soon (within 7 days)
  const nowMs = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  let activeVoucherRemaining = 0;
  const expiringSoonVouchers: Voucher[] = [];
  const voucherRemainingByAccount = new Map<string, number>();

  for (let i = 0; i < filteredVouchers.length; i++) {
    const v = filteredVouchers[i];
    if (v.status !== "active") continue;
    if (v.expires_at && new Date(v.expires_at).getTime() < nowMs) continue;

    const rem = Math.max(0, (Number(v.amount) || 0) - (Number(v.used_amount) || 0));
    activeVoucherRemaining += rem;
    voucherRemainingByAccount.set(
      v.account_id,
      (voucherRemainingByAccount.get(v.account_id) ?? 0) + rem
    );

    if (v.expires_at) {
      const diff = new Date(v.expires_at).getTime() - nowMs;
      if (diff >= 0 && diff <= sevenDaysMs) {
        expiringSoonVouchers.push(v);
      }
    }
  }

  // Cashflow adjustments per account
  const cashflowDeltaByAccount = new Map<string, number>();
  for (let i = 0; i < filteredCashflows.length; i++) {
    const cf = filteredCashflows[i];
    if (!cf.is_real_money) continue;
    const amt = Number(cf.amount) || 0;
    const prev = cashflowDeltaByAccount.get(cf.account_id) ?? 0;
    if (cf.flow_type === "deposit" || cf.flow_type === "bonus_claim") {
      cashflowDeltaByAccount.set(cf.account_id, prev + amt);
    } else if (cf.flow_type === "withdrawal") {
      cashflowDeltaByAccount.set(cf.account_id, prev - amt);
    }
  }

  // Per-account breakdown
  let totalRealEquity = 0;
  const byAccount: ExchangeSummary[] = filteredAccounts.map((acc) => {
    const accTrades = perAccountTrades.get(acc.id) ?? [];
    let accRealPnl = 0;
    let accRawPnl = 0;
    let accSaved = 0;
    let accHarvested = 0;
    let accWins = 0;

    for (let j = 0; j < accTrades.length; j++) {
      const tr = accTrades[j];
      const rp = Number(tr.real_net_pnl) || 0;
      const skp = Number(tr.raw_net_pnl) || 0;
      accRealPnl += rp;
      accRawPnl += skp;
      accSaved += Number(tr.voucher_absorbed_loss) || 0;
      if (tr.margin_source !== "real" && rp > 0) accHarvested += rp;
      if (skp > 0) accWins++;
    }

    const initialReal = Number(acc.real_balance_initial) || 0;
    const cfDelta = cashflowDeltaByAccount.get(acc.id) ?? 0;
    const currentRealEquity = round4(initialReal + cfDelta + accRealPnl);
    totalRealEquity += currentRealEquity;

    const initialVoucher = Number(acc.voucher_balance_initial) || 0;
    const trackedVoucher = voucherRemainingByAccount.get(acc.id) ?? 0;

    return {
      accountId: acc.id,
      exchangeId: acc.exchange_id,
      exchangeName: acc.exchange_name,
      accountLabel: acc.account_label,
      color: acc.color,
      tradeCount: accTrades.length,
      winCount: accWins,
      winRate:
        accTrades.length > 0
          ? Math.round((accWins / accTrades.length) * 1000) / 10
          : 0,
      realNetPnl: round4(accRealPnl),
      rawNetPnl: round4(accRawPnl),
      voucherSaved: round4(accSaved),
      voucherHarvestedProfit: round4(accHarvested),
      currentRealEquity,
      activeVoucherBalance: round4(trackedVoucher > 0 ? trackedVoucher : initialVoucher),
      hasApi: Boolean(acc.api_key_hint),
      lastSyncedAt: acc.last_synced_at,
    };
  });

  const closedCount = closedTrades.length;

  return {
    totalTrades: filteredTrades.length,
    closedTrades: closedCount,
    openTrades: openTradesCount,
    totalRealNetPnl: round4(totalRealNetPnl),
    totalRealEquity: round4(totalRealEquity),
    realProfitFromVouchers: round4(realProfitFromVouchers),
    totalLossSavedByVouchers: round4(totalLossSavedByVouchers),
    realWinRate:
      closedCount > 0 ? Math.round((realWins / closedCount) * 1000) / 10 : 0,
    realProfitFactor: computeProfitFactor(realSeries),
    realMaxDrawdown: computeSeriesDrawdown(realSeries),
    totalRawNetPnl: round4(totalRawNetPnl),
    skillWinRate:
      closedCount > 0 ? Math.round((skillWins / closedCount) * 1000) / 10 : 0,
    skillProfitFactor: computeProfitFactor(rawSeries),
    skillMaxDrawdown: computeSeriesDrawdown(rawSeries),
    avgSkillWin: skillWins > 0 ? round4(skillWinSum / skillWins) : 0,
    avgSkillLoss: skillLossCount > 0 ? round4(skillLossSum / skillLossCount) : 0,
    activeVoucherRemaining: round4(activeVoucherRemaining),
    expiringSoonVouchers,
    byAccount,
    equityCurve,
  };
}
