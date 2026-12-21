import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";

export async function PUT(request: Request) {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();

    const payload = {
      user_id: userId,
      base_capital_override:
        body.baseCapitalOverride !== null &&
        body.baseCapitalOverride !== undefined &&
        body.baseCapitalOverride !== ""
          ? Math.max(0, Number(body.baseCapitalOverride) || 0)
          : null,
      risk_per_trade_pct: Math.min(
        100,
        Math.max(0.01, Number(body.riskPerTradePct) || 3.5)
      ),
      daily_max_loss_r: Math.min(
        500,
        Math.max(0.1, Number(body.dailyMaxLossR) || 2)
      ),
      weekly_target_pct: Math.max(
        0,
        Number.isFinite(Number(body.weeklyTargetPct)) &&
          Number(body.weeklyTargetPct) > 0
          ? Number(body.weeklyTargetPct)
          : 10.5
      ),
      monthly_target_pct: Math.max(
        0,
        Number.isFinite(Number(body.monthlyTargetPct)) &&
          Number(body.monthlyTargetPct) > 0
          ? Number(body.monthlyTargetPct)
          : 45
      ),
      weekly_target_usd_override:
        body.weeklyTargetUsdOverride !== null &&
        body.weeklyTargetUsdOverride !== undefined &&
        body.weeklyTargetUsdOverride !== ""
          ? Math.max(0, Number(body.weeklyTargetUsdOverride) || 0)
          : null,
      monthly_target_usd_override:
        body.monthlyTargetUsdOverride !== null &&
        body.monthlyTargetUsdOverride !== undefined &&
        body.monthlyTargetUsdOverride !== ""
          ? Math.max(0, Number(body.monthlyTargetUsdOverride) || 0)
          : null,
      maker_fee_pct: Math.max(0, Number(body.makerFeePct) ?? 0.02),
      taker_fee_pct: Math.max(0, Number(body.takerFeePct) ?? 0.055),
    };

    const { data, error } = await supabase
      .from("trading_plans")
      .upsert(payload, { onConflict: "user_id" })
      .select("*")
      .single();

    if (error) {
      metric("journal.plan_updated", 1, { outcome: "error" });
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    metric("journal.plan_updated", 1, { outcome: "success" });
    return NextResponse.json({ plan: data });
  } catch (err) {
    metric("journal.plan_updated", 1, { outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}
