import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { JournalDashboard } from "@/components/JournalDashboard";
import { unpackAssetsFromMetadata } from "@/lib/coingecko";
import type {
  Cashflow,
  CexAccount,
  Trade,
  TradingPlan,
  Voucher,
} from "@/lib/types";

const SAFE_ACCOUNT_COLUMNS =
  "id, user_id, exchange_id, exchange_name, account_label, color, real_balance_initial, voucher_balance_initial, default_margin_source, api_key_hint, default_market_type, last_synced_at, is_active, notes, created_at, updated_at";

export default async function HomePage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (!claims?.sub) {
    redirect("/login");
  }

  // Parallel server-side fetches (no waterfalls)
  const [accountsRes, vouchersRes, tradesRes, cashflowsRes, planRes, userRes] =
    await Promise.all([
      supabase
        .from("cex_accounts")
        .select(SAFE_ACCOUNT_COLUMNS)
        .order("created_at", { ascending: true }),
      supabase
        .from("vouchers")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("trades")
        .select("*")
        .order("opened_at", { ascending: false })
        .limit(500),
      supabase
        .from("cashflows")
        .select("*")
        .order("occurred_at", { ascending: false })
        .limit(500),
      supabase
        .from("trading_plans")
        .select("*")
        .eq("user_id", claims.sub)
        .maybeSingle(),
      supabase.auth.getUser(),
    ]);

  const initialAssets = unpackAssetsFromMetadata(
    userRes.data.user?.user_metadata?.tradxxj_assets_v1
  );

  return (
    <JournalDashboard
      userEmail={String(claims.email || "Owner")}
      initialAccounts={(accountsRes.data ?? []) as CexAccount[]}
      initialVouchers={(vouchersRes.data ?? []) as Voucher[]}
      initialTrades={(tradesRes.data ?? []) as Trade[]}
      initialCashflows={(cashflowsRes.data ?? []) as Cashflow[]}
      initialPlan={(planRes.data as TradingPlan | null) ?? null}
      initialAssets={initialAssets}
    />
  );
}
