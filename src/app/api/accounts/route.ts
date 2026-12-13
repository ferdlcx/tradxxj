import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { encryptSecret, maskApiKey } from "@/lib/crypto";
import { getExchangePreset } from "@/lib/exchanges";

const SAFE_ACCOUNT_COLUMNS =
  "id, user_id, exchange_id, exchange_name, account_label, color, real_balance_initial, voucher_balance_initial, default_margin_source, api_key_hint, default_market_type, last_synced_at, is_active, notes, created_at, updated_at";

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const exchangeId = String(body.exchangeId || "bybit").trim().toLowerCase();
    const preset = getExchangePreset(exchangeId);
    const exchangeName = String(body.exchangeName || preset.name).trim();
    const accountLabel = String(
      body.accountLabel || `${exchangeName} Main`
    ).trim();

    const apiKey = body.apiKey ? String(body.apiKey).trim() : "";
    const apiSecret = body.apiSecret ? String(body.apiSecret).trim() : "";
    const passphrase = body.passphrase ? String(body.passphrase).trim() : "";

    const insertPayload: Record<string, unknown> = {
      user_id: userId,
      exchange_id: exchangeId,
      exchange_name: exchangeName,
      account_label: accountLabel,
      color: body.color || preset.color,
      real_balance_initial: Number(body.realBalanceInitial) || 0,
      voucher_balance_initial: Number(body.voucherBalanceInitial) || 0,
      default_margin_source: body.defaultMarginSource || "real",
      default_market_type: body.defaultMarketType || "swap",
      notes: body.notes ? String(body.notes) : null,
    };

    if (apiKey && apiSecret) {
      insertPayload.api_key_hint = maskApiKey(apiKey);
      insertPayload.api_key_enc = encryptSecret(apiKey);
      insertPayload.api_secret_enc = encryptSecret(apiSecret);
      insertPayload.passphrase_enc = passphrase
        ? encryptSecret(passphrase)
        : null;
    }

    const { data, error } = await supabase
      .from("cex_accounts")
      .insert(insertPayload)
      .select(SAFE_ACCOUNT_COLUMNS)
      .single();

    if (error) {
      metric("journal.account_created", 1, {
        provider: exchangeId,
        outcome: "error",
      });
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    metric("journal.account_created", 1, {
      provider: exchangeId,
      outcome: "success",
    });
    return NextResponse.json({ account: data });
  } catch (err) {
    metric("journal.account_created", 1, { outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  } finally {
    metric("journal.account_duration_ms", performance.now() - startedAt);
  }
}

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const id = String(body.id || "");
    if (!id) {
      return NextResponse.json({ error: "Missing account id" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (body.accountLabel !== undefined)
      updates.account_label = String(body.accountLabel).trim();
    if (body.realBalanceInitial !== undefined)
      updates.real_balance_initial = Number(body.realBalanceInitial) || 0;
    if (body.voucherBalanceInitial !== undefined)
      updates.voucher_balance_initial = Number(body.voucherBalanceInitial) || 0;
    if (body.defaultMarginSource !== undefined)
      updates.default_margin_source = body.defaultMarginSource;
    if (body.defaultMarketType !== undefined)
      updates.default_market_type = body.defaultMarketType;
    if (body.notes !== undefined) updates.notes = body.notes;
    if (body.clearApiCredentials) {
      updates.api_key_hint = null;
      updates.api_key_enc = null;
      updates.api_secret_enc = null;
      updates.passphrase_enc = null;
    } else if (body.apiKey && body.apiSecret) {
      const apiKey = String(body.apiKey).trim();
      const apiSecret = String(body.apiSecret).trim();
      const passphrase = body.passphrase ? String(body.passphrase).trim() : "";
      updates.api_key_hint = maskApiKey(apiKey);
      updates.api_key_enc = encryptSecret(apiKey);
      updates.api_secret_enc = encryptSecret(apiSecret);
      updates.passphrase_enc = passphrase ? encryptSecret(passphrase) : null;
    }

    const { data, error } = await supabase
      .from("cex_accounts")
      .update(updates)
      .eq("id", id)
      .eq("user_id", userId)
      .select(SAFE_ACCOUNT_COLUMNS)
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ account: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    const { error } = await supabase
      .from("cex_accounts")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}
