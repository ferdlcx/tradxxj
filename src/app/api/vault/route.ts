import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  parseVaultState,
  serializeVaultState,
  VAULT_EXCHANGE_SENTINEL,
} from "@/lib/vault";
import type { PersonalVaultState } from "@/lib/types";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: row } = await supabase
      .from("cex_accounts")
      .select("id, notes")
      .eq("user_id", userId)
      .eq("exchange_id", VAULT_EXCHANGE_SENTINEL)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    return NextResponse.json({
      vault: parseVaultState(row?.notes),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}

export async function PUT(request: Request) {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as { vault?: PersonalVaultState };
    const serialized = serializeVaultState(
      parseVaultState(JSON.stringify(body.vault ?? {}))
    );

    const { data: existing } = await supabase
      .from("cex_accounts")
      .select("id")
      .eq("user_id", userId)
      .eq("exchange_id", VAULT_EXCHANGE_SENTINEL)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await supabase
        .from("cex_accounts")
        .update({
          notes: serialized,
          is_active: false,
        })
        .eq("id", existing.id)
        .eq("user_id", userId);

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    } else {
      const { error } = await supabase.from("cex_accounts").insert({
        user_id: userId,
        exchange_id: VAULT_EXCHANGE_SENTINEL,
        exchange_name: "Personal Vault",
        account_label: "__vault__",
        color: "#0F766E",
        real_balance_initial: 0,
        voucher_balance_initial: 0,
        default_margin_source: "real",
        default_market_type: "swap",
        is_active: false,
        notes: serialized,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }

    return NextResponse.json({
      vault: parseVaultState(serialized),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}
