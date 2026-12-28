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
    let accountId = String(body.accountId || "").trim();
    const amount = Number(body.amount) || 0;

    if (amount <= 0) {
      return NextResponse.json(
        { error: "Isi nominal lebih dari 0." },
        { status: 400 }
      );
    }

    if (!accountId || accountId === "auto") {
      const { data: existingAcc } = await supabase
        .from("cex_accounts")
        .select("id")
        .eq("user_id", userId)
        .neq("exchange_id", "__vault_state__")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (existingAcc?.id) {
        accountId = existingAcc.id;
      } else {
        const { data: createdAcc, error: accErr } = await supabase
          .from("cex_accounts")
          .insert({
            user_id: userId,
            exchange_id: "wallet",
            exchange_name: "Dompet Utama",
            account_label: "Dompet Utama",
            color: "#0F766E",
            real_balance_initial: 0,
            voucher_balance_initial: 0,
            default_margin_source: "real",
            default_market_type: "spot",
          })
          .select("id")
          .single();

        if (accErr || !createdAcc?.id) {
          return NextResponse.json(
            {
              error:
                accErr?.message || "Gagal menyiapkan Dompet Utama otomatis.",
            },
            { status: 400 }
          );
        }
        accountId = createdAcc.id;
      }
    }

    const { data, error } = await supabase
      .from("cashflows")
      .insert({
        user_id: userId,
        account_id: accountId,
        flow_type: body.flowType || "deposit",
        amount,
        is_real_money:
          body.isRealMoney !== undefined ? Boolean(body.isRealMoney) : true,
        notes: body.notes ? String(body.notes).trim() : null,
        occurred_at: body.occurredAt
          ? new Date(body.occurredAt).toISOString()
          : new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ cashflow: data });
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
      .from("cashflows")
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
