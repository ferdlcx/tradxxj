export type MarginSource =
  | "real"
  | "trial_fund"
  | "loss_rebate"
  | "fee_rebate"
  | "mixed";

export type VoucherType =
  | "trial_fund"
  | "loss_rebate"
  | "fee_rebate"
  | "locked_bonus";

export type VoucherStatus = "active" | "depleted" | "expired";
export type TradeSide = "long" | "short";
export type TradeStatus = "open" | "closed";
export type TradeSource = "manual" | "csv" | "api";
export type MarketType = "spot" | "swap" | "future";
export type CashflowType = "deposit" | "withdrawal" | "bonus_claim" | "transfer";

export interface TradingPlan {
  id?: string;
  user_id?: string;
  base_capital_override: number | null;
  risk_per_trade_pct: number;
  daily_max_loss_r: number;
  weekly_target_pct: number;
  monthly_target_pct: number;
  weekly_target_usd_override: number | null;
  monthly_target_usd_override: number | null;
  maker_fee_pct: number;
  taker_fee_pct: number;
}

export type TargetPeriodKey = "daily" | "weekly" | "monthly";

export type TargetPeriodStatus =
  | "achieved"
  | "almost"
  | "on_track"
  | "idle"
  | "deficit"
  | "locked_out";

export type GuardrailMode = "hybrid" | "weekly" | "daily";

export type DailyWeeklyLockReason =
  | "weekly_target_achieved"
  | "weekly_loss_breached"
  | null;

export interface HybridGuardrailConfig {
  mode: GuardrailMode;
  targetHorizonDays: number;
  activeTradingDaysPerWeek: number;
  weeklyMaxLossUsd: number | null;
  autoSyncActivePocket?: boolean;
}

export type DailyRrReminderKind =
  | "none"
  | "target_rr_exceeded"
  | "max_loss_rr_exceeded"
  | "weekly_target_exceeded"
  | "weekly_max_loss_exceeded"
  | "near_weekly_max_loss"
  | "single_trade_over_1r"
  | "near_max_loss_rr";

export interface DailyRrReminder {
  kind: DailyRrReminderKind;
  shouldAutoPopup: boolean;
  severity: "positive" | "warning" | "danger" | "none";
  ackKey: string;
  title: string;
  message: string;
  actionHint: string;
}

export interface DisciplineCounters {
  effectiveCapital: number;
  isUsingFallbackCapital: boolean;
  riskPerTradePct: number;
  oneRUsd: number;
  // Hybrid momentum guardrail settings
  guardrailMode: GuardrailMode;
  targetHorizonDays: number;
  activeTradingDaysPerWeek: number;
  isSyncedToActivePocket: boolean;
  syncedPocketName: string | null;
  momentumSessionTargetUsd: number;
  // Daily auto-lock when weekly target or loss limit is already breached
  isDailyLockedByWeekly: boolean;
  dailyWeeklyLockReason: DailyWeeklyLockReason;
  // Daily target & guardrail
  dailyMaxLossR: number;
  dailyMaxLossUsd: number;
  todayRealPnl: number;
  todayRawPnl: number;
  todayVoucherHarvest: number;
  todayTradeCount: number;
  todayR: number;
  dailyBufferRemainingUsd: number;
  dailyLossUsedPct: number;
  isDailyLockedOut: boolean;
  isDailyTargetRrExceeded: boolean;
  todayOversizedLossCount: number;
  todayWorstTradeR: number;
  dailyRrReminder: DailyRrReminder;
  dailyTargetPct: number;
  dailyTargetUsd: number;
  dailyProgressPct: number;
  dailyTargetR: number;
  dailyRemainingUsd: number;
  dailySurplusUsd: number;
  dailyStatus: TargetPeriodStatus;
  // Weekly target (Mon-Sun) & weekly loss guardrail
  weekRealPnl: number;
  weekVoucherHarvest: number;
  weekTradeCount: number;
  weeklyTargetPct: number;
  weeklyTargetUsd: number;
  weeklyProgressPct: number;
  weekCurrentR: number;
  weeklyTargetR: number;
  weeklyRemainingUsd: number;
  weeklySurplusUsd: number;
  weekDaysLeft: number;
  weeklyPacePerDayUsd: number;
  weeklyMaxLossUsd: number;
  weeklyBufferRemainingUsd: number;
  weeklyLossUsedPct: number;
  isWeeklyLockedOut: boolean;
  isWeeklyTargetExceeded: boolean;
  weeklyStatus: TargetPeriodStatus;
  // Monthly target
  monthRealPnl: number;
  monthVoucherHarvest: number;
  monthTradeCount: number;
  monthlyTargetPct: number;
  monthlyTargetUsd: number;
  monthlyProgressPct: number;
  monthCurrentR: number;
  monthlyTargetR: number;
  monthlyRemainingUsd: number;
  monthlySurplusUsd: number;
  monthDaysLeft: number;
  monthlyPacePerDayUsd: number;
  monthlyStatus: TargetPeriodStatus;
  // Streaks, expectancy & fee drag
  skillStreakType: "win" | "loss" | "none";
  skillStreakCount: number;
  realLossStreakCount: number;
  totalFeesPaid: number;
  feeDragPct: number;
  expectancyRealUsd: number;
  expectancyRealR: number;
}

export interface CexAccount {
  id: string;
  user_id: string;
  exchange_id: string;
  exchange_name: string;
  account_label: string;
  color: string;
  real_balance_initial: number;
  voucher_balance_initial: number;
  default_margin_source: MarginSource;
  api_key_hint: string | null;
  has_api_credentials?: boolean;
  default_market_type: MarketType;
  last_synced_at: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Voucher {
  id: string;
  user_id: string;
  account_id: string;
  title: string;
  voucher_type: VoucherType;
  amount: number;
  used_amount: number;
  coverage_pct: number;
  profit_withdrawable: boolean;
  expires_at: string | null;
  status: VoucherStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface Trade {
  id: string;
  user_id: string;
  account_id: string;
  voucher_id: string | null;
  symbol: string;
  side: TradeSide;
  status: TradeStatus;
  margin_source: MarginSource;
  leverage: number;
  margin_total: number;
  margin_real: number;
  margin_voucher: number;
  voucher_coverage_pct: number;
  entry_price: number | null;
  exit_price: number | null;
  quantity: number | null;
  gross_pnl: number;
  fee_total: number;
  raw_net_pnl: number;
  voucher_absorbed_loss: number;
  real_net_pnl: number;
  is_manual_pnl_override: boolean;
  setup_tag: string | null;
  emotion_tag: string | null;
  notes: string | null;
  source: TradeSource;
  external_trade_id: string | null;
  opened_at: string;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Cashflow {
  id: string;
  user_id: string;
  account_id: string;
  flow_type: CashflowType;
  amount: number;
  is_real_money: boolean;
  notes: string | null;
  occurred_at: string;
  created_at: string;
}

export interface ExchangeSummary {
  accountId: string;
  exchangeId: string;
  exchangeName: string;
  accountLabel: string;
  color: string;
  tradeCount: number;
  winCount: number;
  winRate: number;
  realNetPnl: number;
  rawNetPnl: number;
  voucherSaved: number;
  voucherHarvestedProfit: number;
  currentRealEquity: number;
  activeVoucherBalance: number;
  hasApi: boolean;
  lastSyncedAt: string | null;
}

export interface EquityPoint {
  date: string;
  label: string;
  realCumulative: number;
  rawCumulative: number;
  dailyReal: number;
  dailyRaw: number;
}

export interface DashboardAnalytics {
  totalTrades: number;
  closedTrades: number;
  openTrades: number;
  totalRealNetPnl: number;
  totalRealEquity: number;
  realProfitFromVouchers: number;
  totalLossSavedByVouchers: number;
  realWinRate: number;
  realProfitFactor: number;
  realMaxDrawdown: number;
  totalRawNetPnl: number;
  skillWinRate: number;
  skillProfitFactor: number;
  skillMaxDrawdown: number;
  avgSkillWin: number;
  avgSkillLoss: number;
  activeVoucherRemaining: number;
  expiringSoonVouchers: Voucher[];
  byAccount: ExchangeSummary[];
  equityCurve: EquityPoint[];
}

export type AssetKind = "crypto" | "fiat";

export type FiatCurrencyCode =
  | "IDR"
  | "USD"
  | "SGD"
  | "MYR"
  | "EUR"
  | "JPY"
  | "GBP"
  | "AUD";

export interface PortfolioAsset {
  id: string;
  kind: AssetKind;
  coinId: string;
  symbol: string;
  name: string;
  quantity: number;
  location: string;
  avgBuyUsd: number | null;
  color: string;
  updatedAt: string;
}

export interface CoinGeckoQuote {
  usd: number;
  idr: number;
  usd24hChange: number;
  lastUpdatedAt: number | null;
}

export interface CoinGeckoMarketPayload {
  usdToIdr: number;
  fiatUsdRates: Record<FiatCurrencyCode, number>;
  quotes: Record<string, CoinGeckoQuote>;
  fetchedAt: string;
  source: "coingecko" | "fallback";
}

export interface CoinGeckoSearchCoin {
  id: string;
  symbol: string;
  name: string;
  marketCapRank: number | null;
  thumb: string | null;
}

export type PocketIconKey =
  | "cpu"
  | "music"
  | "wallet"
  | "laptop"
  | "sparkles"
  | "shield";

export interface GoalPocketEntry {
  id: string;
  amountUsd: number; // positive = deposit into pocket, negative = withdraw
  note: string;
  createdAt: string;
}

export interface GoalPocket {
  id: string;
  name: string;
  targetUsd: number;
  savedUsd: number;
  targetDays: number | null;
  icon: PocketIconKey;
  color: string;
  notes: string | null;
  entries: GoalPocketEntry[];
  createdAt: string;
  updatedAt: string;
}

export type HabitIconKey = "guitar" | "drum" | "music" | "dumbbell" | "book" | "sparkles";

export interface HabitDefinition {
  id: string;
  name: string;
  icon: HabitIconKey;
  targetMinutes: number;
  reminderEnabled: boolean;
  reminderTime: string; // "HH:mm" local 24h format, e.g. "19:00"
  color: string;
  createdAt: string;
}

export interface HabitSession {
  id: string;
  habitId: string;
  dateKey: string; // local YYYY-MM-DD
  durationSeconds: number;
  startedAt: string;
  endedAt: string;
  note: string | null;
}

export interface PersonalVaultState {
  pockets: GoalPocket[];
  activePocketId: string | null;
  tradePocketMap?: Record<string, string>;
  guardrailConfig?: HybridGuardrailConfig;
  habits: HabitDefinition[];
  habitSessions: HabitSession[];
}


