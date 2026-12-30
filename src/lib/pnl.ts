import type {
  Cashflow,
  CexAccount,
  DailyRrReminder,
  DashboardAnalytics,
  DisciplineCounters,
  EquityPoint,
  ExchangeSummary,
  GoalPocket,
  HybridGuardrailConfig,
  MarginSource,
  TargetPeriodKey,
  TargetPeriodStatus,
  Trade,
  TradeSide,
  TradingPlan,
  Voucher,
} from "./types";

function round4(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 10000) / 10000;
}

function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export const DAYS_PER_WEEK = 7;
export const DAYS_PER_MONTH = 30;
export const WEEKS_PER_MONTH = DAYS_PER_MONTH / DAYS_PER_WEEK;

/**
 * Automatically derives Daily (1d), Weekly (7d), and Monthly (30d) target values
 * using consistent calendar math (Daily × 7 = Weekly, Daily × 30 = Monthly).
 */
export function deriveAutoTargets(
  source: TargetPeriodKey,
  rawValue: number,
  _activeDaysPerWeek?: number
): { daily: number; weekly: number; monthly: number } {
  void _activeDaysPerWeek;
  const safe = Number.isFinite(rawValue) && rawValue > 0 ? rawValue : 0;
  if (safe === 0) {
    return { daily: 0, weekly: 0, monthly: 0 };
  }
  switch (source) {
    case "daily": {
      return {
        daily: safe,
        weekly: safe * DAYS_PER_WEEK,
        monthly: safe * DAYS_PER_MONTH,
      };
    }
    case "weekly": {
      const daily = safe / DAYS_PER_WEEK;
      return {
        daily,
        weekly: safe,
        monthly: daily * DAYS_PER_MONTH,
      };
    }
    case "monthly": {
      const daily = safe / DAYS_PER_MONTH;
      return {
        daily,
        weekly: daily * DAYS_PER_WEEK,
        monthly: safe,
      };
    }
  }
}

/**
 * Derives consistent calendar daily/weekly/monthly profit targets & safe momentum
 * loss guardrails from a goal pocket's dollar target and horizon (in calendar days).
 */
export function deriveTargetsFromHorizon(
  targetUsd: number,
  horizonDays: number,
  activeDaysPerWeek = 4
): {
  daily: number;
  weekly: number;
  monthly: number;
  momentumSessionTarget: number;
  recommendedMaxLossPerTrade: number;
  recommendedDailyMaxLoss: number;
  recommendedWeeklyMaxLoss: number;
} {
  const safeTarget = Math.max(0, Number(targetUsd) || 0);
  const safeDays = clamp(Math.round(Number(horizonDays) || 30), 1, 365);
  const activeDays = clamp(Math.round(Number(activeDaysPerWeek) || 4), 1, 7);

  const rawDaily = safeTarget / safeDays;
  const daily = round2(rawDaily);
  const weekly =
    safeDays <= DAYS_PER_WEEK
      ? round2(safeTarget)
      : round2(rawDaily * DAYS_PER_WEEK);
  const monthly =
    safeDays === DAYS_PER_MONTH
      ? round2(safeTarget)
      : round2(rawDaily * DAYS_PER_MONTH);

  const momentumSessionTarget = round2(weekly / activeDays);
  const recommendedWeeklyMaxLoss = round2(Math.max(3, weekly * 0.5));
  const recommendedDailyMaxLoss = round2(
    Math.max(1.5, recommendedWeeklyMaxLoss * 0.4)
  );
  const recommendedMaxLossPerTrade = round2(
    Math.max(1, recommendedDailyMaxLoss * 0.5)
  );

  return {
    daily,
    weekly,
    monthly,
    momentumSessionTarget,
    recommendedMaxLossPerTrade,
    recommendedDailyMaxLoss,
    recommendedWeeklyMaxLoss,
  };
}

export const DEFAULT_TRADING_PLAN: TradingPlan = {
  base_capital_override: null,
  risk_per_trade_pct: 2.0,
  daily_max_loss_r: 2.5,
  weekly_target_pct: 28.0,
  monthly_target_pct: 120.0,
  weekly_target_usd_override: null,
  monthly_target_usd_override: null,
  maker_fee_pct: 0.02,
  taker_fee_pct: 0.055,
};

export function estimateGrossPnlFromPrices(params: {
  side: TradeSide;
  entryPrice?: number | null;
  exitPrice?: number | null;
  quantity?: number | null;
  marginTotal?: number | null;
  leverage?: number | null;
}): number | null {
  const { side, entryPrice, exitPrice, quantity, marginTotal, leverage } =
    params;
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

export function calculateDualPnl(input: DualPnlInput): DualPnlResult {
  const grossPnl = Number.isFinite(input.grossPnl) ? input.grossPnl : 0;
  const feeTotal = Math.max(
    0,
    Number.isFinite(input.feeTotal) ? input.feeTotal : 0
  );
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

  const nowMs = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  let activeVoucherRemaining = 0;
  const expiringSoonVouchers: Voucher[] = [];
  const voucherRemainingByAccount = new Map<string, number>();

  for (let i = 0; i < filteredVouchers.length; i++) {
    const v = filteredVouchers[i];
    if (v.status !== "active") continue;
    if (v.expires_at && new Date(v.expires_at).getTime() < nowMs) continue;

    const rem = Math.max(
      0,
      (Number(v.amount) || 0) - (Number(v.used_amount) || 0)
    );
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
    const basePrincipal = Math.max(0, initialReal + cfDelta);
    // Non-compounding mode: positive PnL is harvested into Goal Pockets, never rolled into base trading capital
    const currentRealEquity = round4(
      accRealPnl < 0 ? Math.max(0, basePrincipal + accRealPnl) : basePrincipal
    );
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
      activeVoucherBalance: round4(
        trackedVoucher > 0 ? trackedVoucher : initialVoucher
      ),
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

function resolvePeriodStatus(params: {
  realPnl: number;
  targetUsd: number;
  progressPct: number;
  tradeCount: number;
  isLockedOut?: boolean;
}): TargetPeriodStatus {
  if (params.isLockedOut) return "locked_out";
  const roundedPnl = round2(params.realPnl);
  const roundedTarget = round2(params.targetUsd);
  if (roundedTarget > 0 && roundedPnl >= roundedTarget) {
    return "achieved";
  }
  if (roundedPnl < 0) return "deficit";
  if (roundedPnl === 0 || params.tradeCount === 0) return "idle";
  if (params.progressPct >= 75) return "almost";
  return "on_track";
}

function computeProgressPct(realPnl: number, targetUsd: number): number {
  const roundedPnl = round2(realPnl);
  const roundedTarget = round2(targetUsd);
  if (roundedTarget <= 0) return 0;
  const raw = Math.round((roundedPnl / roundedTarget) * 1000) / 10;
  if (roundedPnl < roundedTarget && raw >= 100) return 99.9;
  return raw;
}

/**
 * Computes Daily, Weekly & Monthly target progress & status, Daily -2R circuit breaker,
 * Win/Loss streaks, Expectancy in R, and CEX Fee Drag %.
 */
export function computeDisciplineCounters(params: {
  trades: Trade[];
  totalRealEquity: number;
  plan?: TradingPlan | null;
  filterAccountId?: string;
  guardrailConfig?: HybridGuardrailConfig | null;
  activePocket?: GoalPocket | null;
}): DisciplineCounters {
  const plan = params.plan ?? DEFAULT_TRADING_PLAN;
  const guardrailMode = params.guardrailConfig?.mode ?? "hybrid";
  const targetHorizonDays = clamp(
    Math.round(Number(params.guardrailConfig?.targetHorizonDays) || 30),
    1,
    365
  );
  const activeTradingDaysPerWeek = clamp(
    Math.round(Number(params.guardrailConfig?.activeTradingDaysPerWeek) || 4),
    1,
    7
  );
  const autoSyncActivePocket =
    params.guardrailConfig?.autoSyncActivePocket !== false;
  const syncedPocket =
    autoSyncActivePocket &&
    params.activePocket &&
    params.activePocket.targetUsd > 0
      ? params.activePocket
      : null;
  const isSyncedToActivePocket = Boolean(syncedPocket);
  const syncedPocketName = syncedPocket?.name ?? null;
  const filteredTrades = (
    params.filterAccountId && params.filterAccountId !== "all"
      ? params.trades.filter((t) => t.account_id === params.filterAccountId)
      : params.trades
  ).filter((t) => t.status === "closed");

  const overrideCap =
    plan.base_capital_override !== null &&
    plan.base_capital_override !== undefined &&
    Number(plan.base_capital_override) > 0
      ? Number(plan.base_capital_override)
      : null;

  const isUsingFallbackCapital =
    overrideCap === null && params.totalRealEquity <= 0;
  const effectiveCapital =
    overrideCap ?? (params.totalRealEquity > 0 ? params.totalRealEquity : 50);

  const syncedTargets = syncedPocket
    ? deriveTargetsFromHorizon(
        syncedPocket.targetUsd,
        syncedPocket.targetDays && syncedPocket.targetDays > 0
          ? syncedPocket.targetDays
          : targetHorizonDays,
        activeTradingDaysPerWeek
      )
    : null;

  const hasCustomPlan = Boolean(params.plan);
  const riskPerTradePct = hasCustomPlan
    ? Math.max(0.01, Number(plan.risk_per_trade_pct) || 2.0)
    : syncedTargets && effectiveCapital > 0
      ? round4((syncedTargets.recommendedMaxLossPerTrade / effectiveCapital) * 100)
      : Math.max(0.01, Number(plan.risk_per_trade_pct) || 2.0);
  const rawOneRUsd = hasCustomPlan
    ? (effectiveCapital * riskPerTradePct) / 100
    : syncedTargets
      ? syncedTargets.recommendedMaxLossPerTrade
      : (effectiveCapital * riskPerTradePct) / 100;
  const oneRUsd = round2(rawOneRUsd);

  const dailyMaxLossR = hasCustomPlan
    ? Math.max(0.1, Number(plan.daily_max_loss_r) || 2.5)
    : syncedTargets && rawOneRUsd > 0
      ? round4(syncedTargets.recommendedDailyMaxLoss / rawOneRUsd)
      : Math.max(0.1, Number(plan.daily_max_loss_r) || 2.5);
  const dailyMaxLossUsd = hasCustomPlan
    ? round2(rawOneRUsd * dailyMaxLossR)
    : syncedTargets
      ? syncedTargets.recommendedDailyMaxLoss
      : round2(rawOneRUsd * dailyMaxLossR);
  const weeklyMaxLossUsd =
    params.guardrailConfig?.weeklyMaxLossUsd !== null &&
    params.guardrailConfig?.weeklyMaxLossUsd !== undefined &&
    Number(params.guardrailConfig.weeklyMaxLossUsd) > 0
      ? round2(Number(params.guardrailConfig.weeklyMaxLossUsd))
      : syncedTargets && !hasCustomPlan
        ? syncedTargets.recommendedWeeklyMaxLoss
        : round2(dailyMaxLossUsd * 2.5);

  const rawWeeklyPct = Math.max(0, Number(plan.weekly_target_pct) || 28);
  const weeklyTargetUsd = syncedTargets
    ? syncedTargets.weekly
    : plan.weekly_target_usd_override !== null &&
        plan.weekly_target_usd_override !== undefined &&
        Number(plan.weekly_target_usd_override) > 0
      ? round2(Number(plan.weekly_target_usd_override))
      : round2((effectiveCapital * rawWeeklyPct) / 100);
  const weeklyTargetPct =
    effectiveCapital > 0
      ? round2((weeklyTargetUsd / effectiveCapital) * 100)
      : round2(rawWeeklyPct);

  const rawMonthlyPct = Math.max(0, Number(plan.monthly_target_pct) || 120);
  const monthlyTargetUsd = syncedTargets
    ? syncedTargets.monthly
    : plan.monthly_target_usd_override !== null &&
        plan.monthly_target_usd_override !== undefined &&
        Number(plan.monthly_target_usd_override) > 0
      ? round2(Number(plan.monthly_target_usd_override))
      : round2((effectiveCapital * rawMonthlyPct) / 100);
  const monthlyTargetPct =
    effectiveCapital > 0
      ? round2((monthlyTargetUsd / effectiveCapital) * 100)
      : round2(rawMonthlyPct);

  const dailyTargetUsd = syncedTargets
    ? syncedTargets.daily
    : round2(weeklyTargetUsd / DAYS_PER_WEEK);
  const dailyTargetPct =
    effectiveCapital > 0
      ? round2((dailyTargetUsd / effectiveCapital) * 100)
      : round2(weeklyTargetPct / DAYS_PER_WEEK);
  const momentumSessionTargetUsd = round2(
    weeklyTargetUsd / activeTradingDaysPerWeek
  );

  // Calendar boundaries in user's local timezone
  const now = new Date();
  const todayStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  // ISO week start (Monday 00:00)
  const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon...
  const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const isoDay = dayOfWeek === 0 ? 7 : dayOfWeek; // 1=Mon .. 7=Sun
  const weekDaysLeft = Math.max(1, 8 - isoDay);

  const weekStartDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - diffToMonday,
    0,
    0,
    0,
    0
  );
  const weekStart = weekStartDate.getTime();
  const localWeekKey = `${weekStartDate.getFullYear()}-${String(
    weekStartDate.getMonth() + 1
  ).padStart(2, "0")}-${String(weekStartDate.getDate()).padStart(2, "0")}`;

  const monthStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
    0,
    0,
    0,
    0
  ).getTime();
  const daysInCurrentMonth = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0
  ).getDate();
  const monthDaysLeft = Math.max(1, daysInCurrentMonth - now.getDate() + 1);

  let todayRealPnl = 0;
  let todayRawPnl = 0;
  let todayVoucherHarvest = 0;
  let todayTradeCount = 0;
  let todayOversizedLossCount = 0;
  let todayWorstTradeR = 0;

  let weekRealPnl = 0;
  let weekVoucherHarvest = 0;
  let weekTradeCount = 0;

  let monthRealPnl = 0;
  let monthVoucherHarvest = 0;
  let monthTradeCount = 0;

  let totalFeesPaid = 0;
  let grossWinningPnl = 0;
  let totalRealSum = 0;

  // Sort newest first for streak calculation
  const newestFirst = [...filteredTrades].sort(
    (a, b) =>
      new Date(b.closed_at || b.opened_at).getTime() -
      new Date(a.closed_at || a.opened_at).getTime()
  );

  for (let i = 0; i < newestFirst.length; i++) {
    const tr = newestFirst[i];
    const ts = new Date(tr.closed_at || tr.opened_at).getTime();
    const realPnl = Number(tr.real_net_pnl) || 0;
    const rawPnl = Number(tr.raw_net_pnl) || 0;
    const grossPnl = Number(tr.gross_pnl) || 0;
    const fee = Math.max(0, Number(tr.fee_total) || 0);

    totalRealSum += realPnl;
    totalFeesPaid += fee;
    if (grossPnl > 0) grossWinningPnl += grossPnl;

    if (ts >= todayStart) {
      todayRealPnl += realPnl;
      todayRawPnl += rawPnl;
      if (tr.margin_source !== "real" && realPnl > 0) {
        todayVoucherHarvest += realPnl;
      }
      if (oneRUsd > 0 && realPnl < 0) {
        const tradeR = round2(realPnl / oneRUsd);
        if (tradeR < todayWorstTradeR) {
          todayWorstTradeR = tradeR;
        }
        if (realPnl < -oneRUsd * 1.05) {
          todayOversizedLossCount++;
        }
      }
      todayTradeCount++;
    }
    if (ts >= weekStart) {
      weekRealPnl += realPnl;
      if (tr.margin_source !== "real" && realPnl > 0) {
        weekVoucherHarvest += realPnl;
      }
      weekTradeCount++;
    }
    if (ts >= monthStart) {
      monthRealPnl += realPnl;
      if (tr.margin_source !== "real" && realPnl > 0) {
        monthVoucherHarvest += realPnl;
      }
      monthTradeCount++;
    }
  }

  // Skill streak (raw_net_pnl)
  let skillStreakType: "win" | "loss" | "none" = "none";
  let skillStreakCount = 0;
  for (let i = 0; i < newestFirst.length; i++) {
    const rawPnl = Number(newestFirst[i].raw_net_pnl) || 0;
    if (rawPnl === 0) continue;
    const curType = rawPnl > 0 ? "win" : "loss";
    if (skillStreakType === "none") {
      skillStreakType = curType;
      skillStreakCount = 1;
    } else if (skillStreakType === curType) {
      skillStreakCount++;
    } else {
      break;
    }
  }

  // Consecutive real-money loss streak (for anti-revenge tilt warning)
  let realLossStreakCount = 0;
  for (let i = 0; i < newestFirst.length; i++) {
    const rp = Number(newestFirst[i].real_net_pnl) || 0;
    if (rp < 0) {
      realLossStreakCount++;
    } else if (rp > 0) {
      break;
    }
  }

  const roundedTodayPnl = round2(todayRealPnl);
  const roundedWeekPnl = round2(weekRealPnl);
  const roundedMonthPnl = round2(monthRealPnl);

  const todayR = oneRUsd > 0 ? round2(roundedTodayPnl / oneRUsd) : 0;
  const dailyTargetR = oneRUsd > 0 ? round2(dailyTargetUsd / oneRUsd) : 0;
  const dailyBufferRemainingUsd = round2(
    Math.max(0, dailyMaxLossUsd + Math.min(0, roundedTodayPnl))
  );
  const dailyLossUsedPct =
    dailyMaxLossUsd > 0 && roundedTodayPnl < 0
      ? Math.min(
          100,
          Math.round((Math.abs(roundedTodayPnl) / dailyMaxLossUsd) * 100)
        )
      : 0;
  const isDailyLockedOut =
    dailyMaxLossUsd > 0 && roundedTodayPnl <= -dailyMaxLossUsd;
  const isDailyTargetRrExceeded =
    dailyTargetUsd > 0 && roundedTodayPnl >= dailyTargetUsd;

  const weeklyBufferRemainingUsd = round2(
    Math.max(0, weeklyMaxLossUsd + Math.min(0, roundedWeekPnl))
  );
  const weeklyLossUsedPct =
    weeklyMaxLossUsd > 0 && roundedWeekPnl < 0
      ? Math.min(
          100,
          Math.round((Math.abs(roundedWeekPnl) / weeklyMaxLossUsd) * 100)
        )
      : 0;
  const isWeeklyLockedOut =
    weeklyMaxLossUsd > 0 && roundedWeekPnl <= -weeklyMaxLossUsd;
  const isWeeklyTargetExceeded =
    weeklyTargetUsd > 0 && roundedWeekPnl >= weeklyTargetUsd;

  const weeklyLockByLoss = isWeeklyLockedOut;
  const weeklyLockByTarget =
    isWeeklyTargetExceeded && guardrailMode !== "daily";
  const isDailyLockedByWeekly = weeklyLockByLoss || weeklyLockByTarget;
  const dailyWeeklyLockReason = weeklyLockByLoss
    ? "weekly_loss_breached"
    : weeklyLockByTarget
      ? "weekly_target_achieved"
      : null;

  const dailyProgressPct = computeProgressPct(roundedTodayPnl, dailyTargetUsd);
  const weeklyProgressPct = computeProgressPct(roundedWeekPnl, weeklyTargetUsd);
  const monthlyProgressPct = computeProgressPct(
    roundedMonthPnl,
    monthlyTargetUsd
  );

  const dailyRemainingUsd = round2(Math.max(0, dailyTargetUsd - roundedTodayPnl));
  const dailySurplusUsd = round2(Math.max(0, roundedTodayPnl - dailyTargetUsd));

  const weeklyRemainingUsd = round2(
    Math.max(0, weeklyTargetUsd - roundedWeekPnl)
  );
  const weeklySurplusUsd = round2(
    Math.max(0, roundedWeekPnl - weeklyTargetUsd)
  );
  const weeklyPacePerDayUsd = round2(weeklyRemainingUsd / weekDaysLeft);

  const monthlyRemainingUsd = round2(
    Math.max(0, monthlyTargetUsd - roundedMonthPnl)
  );
  const monthlySurplusUsd = round2(
    Math.max(0, roundedMonthPnl - monthlyTargetUsd)
  );
  const monthlyPacePerDayUsd = round2(monthlyRemainingUsd / monthDaysLeft);

  const dailyStatus = resolvePeriodStatus({
    realPnl: roundedTodayPnl,
    targetUsd: dailyTargetUsd,
    progressPct: dailyProgressPct,
    tradeCount: todayTradeCount,
    isLockedOut: isDailyLockedOut,
  });

  const weeklyStatus = resolvePeriodStatus({
    realPnl: roundedWeekPnl,
    targetUsd: weeklyTargetUsd,
    progressPct: weeklyProgressPct,
    tradeCount: weekTradeCount,
    isLockedOut: isWeeklyLockedOut,
  });

  const monthlyStatus = resolvePeriodStatus({
    realPnl: roundedMonthPnl,
    targetUsd: monthlyTargetUsd,
    progressPct: monthlyProgressPct,
    tradeCount: monthTradeCount,
  });

  // Local YYYY-MM-DD key for automatic daily Dollar reminder acknowledgment
  const localDateKey = `${now.getFullYear()}-${String(
    now.getMonth() + 1
  ).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const halfRUsd = round2(oneRUsd * 0.5);
  const worstLossUsd = round2(Math.abs(todayWorstTradeR * oneRUsd));
  const acctScope = params.filterAccountId ?? "all";

  let dailyRrReminder: DailyRrReminder = {
    kind: "none",
    shouldAutoPopup: false,
    severity: "none",
    ackKey: "",
    title: "",
    message: "",
    actionHint: "",
  };

  if (isWeeklyLockedOut) {
    dailyRrReminder = {
      kind: "weekly_max_loss_exceeded",
      shouldAutoPopup: true,
      severity: "danger",
      ackKey: `${localWeekKey}:weekly_max_loss_exceeded:${acctScope}`,
      title: `STOP MINGGU INI! Batas Rugi Mingguan (-$${weeklyMaxLossUsd.toFixed(2)}) Terlewati`,
      message: `Rugi uang asli minggu ini sudah -$${Math.abs(roundedWeekPnl).toFixed(2)}, melewati batas aman mingguan -$${weeklyMaxLossUsd.toFixed(2)}.`,
      actionHint:
        "Wajib istirahat trading uang asli sampai Senin depan agar modal kerja tetap aman. Evaluasi jurnal dulu sebelum masuk lagi.",
    };
  } else if (isDailyLockedOut) {
    dailyRrReminder = {
      kind: "max_loss_rr_exceeded",
      shouldAutoPopup: true,
      severity: "danger",
      ackKey: `${localDateKey}:max_loss_rr_exceeded:${acctScope}`,
      title: `STOP HARI INI! Batas Rugi Harian (-$${dailyMaxLossUsd.toFixed(2)}) Terlewati`,
      message: `Rugi uang asli hari ini sudah -$${Math.abs(roundedTodayPnl).toFixed(2)} (sisa jatah aman mingguan tinggal $${weeklyBufferRemainingUsd.toFixed(2)}).`,
      actionHint:
        "Tutup chart hari ini agar tidak balas dendam (revenge trade). Tunggu momentum baru besok.",
    };
  } else if (
    isWeeklyTargetExceeded &&
    (guardrailMode === "hybrid" || guardrailMode === "weekly")
  ) {
    const surplusTxt =
      weeklySurplusUsd > 0
        ? ` (surplus +$${weeklySurplusUsd.toFixed(2)} di atas target)`
        : "";
    dailyRrReminder = {
      kind: "weekly_target_exceeded",
      shouldAutoPopup: true,
      severity: "positive",
      ackKey: `${localWeekKey}:weekly_target_exceeded:${acctScope}`,
      title: `CUKUP MINGGU INI! Target Mingguan (+$${weeklyTargetUsd.toFixed(2)}) Tercapai!`,
      message: `Profit uang asli minggu ini sudah +$${roundedWeekPnl.toFixed(2)} dari target mingguan +$${weeklyTargetUsd.toFixed(2)}${surplusTxt}.`,
      actionHint:
        "Stop trading & amankan profit ke Kantong Target / tarik IDR agar hasil minggu ini tidak balik terkikis overtrade!",
    };
  } else if (
    isDailyTargetRrExceeded &&
    (guardrailMode === "hybrid" || guardrailMode === "daily")
  ) {
    const surplusTxt =
      dailySurplusUsd > 0
        ? ` (surplus +$${dailySurplusUsd.toFixed(2)} di atas target)`
        : "";
    dailyRrReminder = {
      kind: "target_rr_exceeded",
      shouldAutoPopup: true,
      severity: "positive",
      ackKey: `${localDateKey}:target_rr_exceeded:${acctScope}`,
      title: `CUKUP HARI INI! Target Harian (+$${dailyTargetUsd.toFixed(2)}) Tercapai!`,
      message: `Profit uang asli hari ini sudah +$${roundedTodayPnl.toFixed(2)} dari target harian +$${dailyTargetUsd.toFixed(2)}${surplusTxt}.`,
      actionHint: `Kunci profit & tutup chart hari ini agar tidak overtrade. Bila tetap ada momentum A+, batasi siap rugi maks $${halfRUsd.toFixed(2)} saja.`,
    };
  } else if (weeklyLossUsedPct >= 75) {
    dailyRrReminder = {
      kind: "near_weekly_max_loss",
      shouldAutoPopup: false,
      severity: "warning",
      ackKey: `${localWeekKey}:near_weekly_max_loss:${acctScope}`,
      title: `Peringatan Dini Mingguan: ${weeklyLossUsedPct}% Batas Rugi Terpakai`,
      message: `Rugi minggu ini -$${Math.abs(roundedWeekPnl).toFixed(2)} dari batas maksimal -$${weeklyMaxLossUsd.toFixed(2)} (sisa aman mingguan tinggal $${weeklyBufferRemainingUsd.toFixed(2)}).`,
      actionHint: `Pilih setup momentum terbaik saja dan kecilkan siap rugi ke maks $${halfRUsd.toFixed(2)}/trade.`,
    };
  } else if (dailyLossUsedPct >= 75) {
    dailyRrReminder = {
      kind: "near_max_loss_rr",
      shouldAutoPopup: false,
      severity: "warning",
      ackKey: `${localDateKey}:near_max_loss_rr:${acctScope}`,
      title: `Peringatan Dini: ${dailyLossUsedPct}% Batas Rugi Harian Terpakai`,
      message: `Rugi hari ini -$${Math.abs(roundedTodayPnl).toFixed(2)} dari batas maksimal -$${dailyMaxLossUsd.toFixed(2)} (sisa aman tinggal $${dailyBufferRemainingUsd.toFixed(2)}).`,
      actionHint: `Kecilkan ukuran posisi berikutnya (maksimal siap rugi $${halfRUsd.toFixed(2)}) sampai kembali profit.`,
    };
  } else if (todayOversizedLossCount > 0) {
    dailyRrReminder = {
      kind: "single_trade_over_1r",
      shouldAutoPopup: false,
      severity: "warning",
      ackKey: `${localDateKey}:single_trade_over_1r:${acctScope}`,
      title: `Reminder Ukuran Posisi: Ada Trade Rugi Melebihi -$${oneRUsd.toFixed(2)}`,
      message: `Tercatat ${todayOversizedLossCount} transaksi uang asli hari ini yang ruginya melebihi batas -$${oneRUsd.toFixed(2)}/trade (terbesar -$${worstLossUsd.toFixed(2)}).`,
      actionHint: `Gunakan Kalkulator Ukuran Posisi ($) sebelum entry berikutnya agar rugi saat kena Stop Loss terkunci di -$${oneRUsd.toFixed(2)}.`,
    };
  }

  const expectancyRealUsd =
    newestFirst.length > 0 ? round2(totalRealSum / newestFirst.length) : 0;

  return {
    effectiveCapital: round2(effectiveCapital),
    isUsingFallbackCapital,
    riskPerTradePct,
    oneRUsd,
    guardrailMode,
    targetHorizonDays,
    activeTradingDaysPerWeek,
    isSyncedToActivePocket,
    syncedPocketName,
    momentumSessionTargetUsd,
    isDailyLockedByWeekly,
    dailyWeeklyLockReason,
    dailyMaxLossR,
    dailyMaxLossUsd,
    todayRealPnl: roundedTodayPnl,
    todayRawPnl: round2(todayRawPnl),
    todayVoucherHarvest: round2(todayVoucherHarvest),
    todayTradeCount,
    todayR,
    dailyBufferRemainingUsd,
    dailyLossUsedPct,
    isDailyLockedOut,
    isDailyTargetRrExceeded,
    todayOversizedLossCount,
    todayWorstTradeR,
    dailyRrReminder,
    dailyTargetPct,
    dailyTargetUsd,
    dailyProgressPct,
    dailyTargetR,
    dailyRemainingUsd,
    dailySurplusUsd,
    dailyStatus,
    weekRealPnl: roundedWeekPnl,
    weekVoucherHarvest: round2(weekVoucherHarvest),
    weekTradeCount,
    weeklyTargetPct,
    weeklyTargetUsd,
    weeklyProgressPct,
    weekCurrentR: oneRUsd > 0 ? round2(roundedWeekPnl / oneRUsd) : 0,
    weeklyTargetR: oneRUsd > 0 ? round2(weeklyTargetUsd / oneRUsd) : 0,
    weeklyRemainingUsd,
    weeklySurplusUsd,
    weekDaysLeft,
    weeklyPacePerDayUsd,
    weeklyMaxLossUsd,
    weeklyBufferRemainingUsd,
    weeklyLossUsedPct,
    isWeeklyLockedOut,
    isWeeklyTargetExceeded,
    weeklyStatus,
    monthRealPnl: roundedMonthPnl,
    monthVoucherHarvest: round2(monthVoucherHarvest),
    monthTradeCount,
    monthlyTargetPct,
    monthlyTargetUsd,
    monthlyProgressPct,
    monthCurrentR: oneRUsd > 0 ? round2(roundedMonthPnl / oneRUsd) : 0,
    monthlyTargetR: oneRUsd > 0 ? round2(monthlyTargetUsd / oneRUsd) : 0,
    monthlyRemainingUsd,
    monthlySurplusUsd,
    monthDaysLeft,
    monthlyPacePerDayUsd,
    monthlyStatus,
    skillStreakType,
    skillStreakCount,
    realLossStreakCount,
    totalFeesPaid: round2(totalFeesPaid),
    feeDragPct:
      grossWinningPnl > 0
        ? Math.round((totalFeesPaid / grossWinningPnl) * 1000) / 10
        : 0,
    expectancyRealUsd,
    expectancyRealR: oneRUsd > 0 ? round2(expectancyRealUsd / oneRUsd) : 0,
  };
}
