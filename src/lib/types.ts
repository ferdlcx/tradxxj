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
  // Real wallet metrics
  totalRealNetPnl: number;
  totalRealEquity: number;
  realProfitFromVouchers: number;
  totalLossSavedByVouchers: number;
  realWinRate: number;
  realProfitFactor: number;
  realMaxDrawdown: number;
  // Pure trading skill metrics
  totalRawNetPnl: number;
  skillWinRate: number;
  skillProfitFactor: number;
  skillMaxDrawdown: number;
  avgSkillWin: number;
  avgSkillLoss: number;
  // Active bonus inventory
  activeVoucherRemaining: number;
  expiringSoonVouchers: Voucher[];
  // Breakdowns
  byAccount: ExchangeSummary[];
  equityCurve: EquityPoint[];
}
