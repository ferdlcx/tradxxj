import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const accountId = String(body.accountId || "");
    if (!accountId) {
      return NextResponse.json(
        { error: "Pilih akun CEX untuk voucher ini." },
        { status: 400 }
      );
    }

    const voucherType = body.voucherType || "trial_fund";
    const coveragePct =
      body.coveragePct !== undefined
        ? Number(body.coveragePct)
        : voucherType === "trial_fund"
          ? 100
          : 50;

    const { data, error } = await supabase
      .from("vouchers")
      .insert({
        user_id: userId,
        account_id: accountId,
        title: String(body.title || "Bonus Voucher").trim(),
        voucher_type: voucherType,
        amount: Math.max(0, Number(body.amount) || 0),
        used_amount: Math.max(0, Number(body.usedAmount) || 0),
        coverage_pct: coveragePct,
        profit_withdrawable:
          body.profitWithdrawable !== undefined
            ? Boolean(body.profitWithdrawable)
            : voucherType !== "locked_bonus",
        expires_at: body.expiresAt
          ? new Date(body.expiresAt).toISOString()
          : null,
        status: "active",
        notes: body.notes ? String(body.notes).trim() : null,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ voucher: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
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
      return NextResponse.json({ error: "Missing voucher id" }, { status: 400 });
    }

    const updates: Record<string, unknown> = {};
    if (body.status !== undefined) updates.status = body.status;
    if (body.usedAmount !== undefined)
      updates.used_amount = Math.max(0, Number(body.usedAmount) || 0);

    const { data, error } = await supabase
      .from("vouchers")
      .update(updates)
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ voucher: data });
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
      .from("vouchers")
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
