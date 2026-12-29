import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { decryptSecret } from "@/lib/crypto";
import { fetchTradesFromCexApi } from "@/lib/cex-sync";
import { calculateDualPnl } from "@/lib/pnl";
import type { MarginSource, MarketType } from "@/lib/types";

export async function POST(request: Request) {
  const startedAt = performance.now();
  let providerTag = "unknown";

  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    const userId = claimsData?.claims?.sub;

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const accountId = String(body.accountId || "");
    const symbolsInput = Array.isArray(body.symbols)
      ? body.symbols.map((s: unknown) => String(s).trim()).filter(Boolean)
      : undefined;
    const overrideMarginSource = body.marginSource as MarginSource | undefined;

    if (!accountId) {
      return NextResponse.json(
        { error: "Pilih akun CEX terlebih dahulu." },
        { status: 400 }
      );
    }

    const { data: account, error: accErr } = await supabase
      .from("cex_accounts")
      .select("*")
      .eq("id", accountId)
      .eq("user_id", userId)
      .single();

    if (accErr || !account) {
      return NextResponse.json(
        { error: "Akun CEX tidak ditemukan." },
        { status: 404 }
      );
    }

    providerTag = String(account.exchange_id || "custom").slice(0, 24);

    if (!account.api_key_enc || !account.api_secret_enc) {
      return NextResponse.json(
        {
          error:
            "API Key Read-Only belum diisi pada akun CEX ini. Tambahkan API Key di tab Akun CEX atau gunakan Import CSV.",
        },
        { status: 400 }
      );
    }

    const apiKey = decryptSecret(account.api_key_enc);
    const apiSecret = decryptSecret(account.api_secret_enc);
    const passphrase = account.passphrase_enc
      ? decryptSecret(account.passphrase_enc)
      : null;

    const sinceMs = body.daysBack
      ? Date.now() - Number(body.daysBack) * 24 * 60 * 60 * 1000
      : Date.now() - 30 * 24 * 60 * 60 * 1000;

    const fetched = await fetchTradesFromCexApi({
      exchangeId: account.exchange_id,
      apiKey,
      apiSecret,
      passphrase,
      marketType: (account.default_market_type || "swap") as MarketType,
      symbolsHint: symbolsInput,
      sinceMs,
    });

    const marginSource: MarginSource =
      overrideMarginSource ||
      (account.default_margin_source as MarginSource) ||
      "real";
    const coveragePct =
      marginSource === "trial_fund"
        ? 100
        : marginSource === "real"
          ? 0
          : 50;

    let importedCount = 0;

    if (fetched.length > 0) {
      const rows = fetched.map((tr) => {
        const dual = calculateDualPnl({
          grossPnl: tr.grossPnl,
          feeTotal: tr.feeTotal,
          marginSource,
          voucherCoveragePct: coveragePct,
        });

        return {
          user_id: userId,
          account_id: accountId,
          symbol: tr.symbol,
          side: tr.side,
          status: "closed",
          margin_source: marginSource,
          leverage: 10,
          margin_total: 0,
          margin_real: 0,
          margin_voucher: 0,
          voucher_coverage_pct: coveragePct,
          entry_price: tr.entryPrice,
          exit_price: tr.exitPrice,
          quantity: tr.quantity,
          gross_pnl: tr.grossPnl,
          fee_total: tr.feeTotal,
          raw_net_pnl: dual.rawNetPnl,
          voucher_absorbed_loss: dual.voucherAbsorbedLoss,
          real_net_pnl: dual.realNetPnl,
          source: "api",
          external_trade_id: tr.externalTradeId,
          opened_at: tr.openedAt,
          closed_at: tr.closedAt,
        };
      });

      const candidateExtIds = Array.from(
        new Set(
          rows.map((r) => String(r.external_trade_id || "")).filter(Boolean)
        )
      );
      const existingKeys = new Set<string>();
      if (candidateExtIds.length > 0) {
        const { data: existingRows, error: checkErr } = await supabase
          .from("trades")
          .select("account_id, external_trade_id")
          .eq("user_id", userId)
          .eq("account_id", accountId)
          .in("external_trade_id", candidateExtIds);

        if (checkErr) {
          throw new Error(checkErr.message);
        }
        for (const row of existingRows ?? []) {
          if (row.account_id && row.external_trade_id) {
            existingKeys.add(`${row.account_id}::${row.external_trade_id}`);
          }
        }
      }

      const rowsToInsert = rows.filter(
        (r) => !existingKeys.has(`${r.account_id}::${r.external_trade_id}`)
      );

      if (rowsToInsert.length > 0) {
        const { data: inserted, error: insertErr } = await supabase
          .from("trades")
          .insert(rowsToInsert)
          .select("id");

        if (!insertErr) {
          importedCount = inserted?.length ?? 0;
        } else if (insertErr.code === "23505") {
          for (const row of rowsToInsert) {
            const { data: oneRow, error: oneErr } = await supabase
              .from("trades")
              .insert(row)
              .select("id")
              .single();

            if (!oneErr && oneRow) {
              importedCount++;
            } else if (oneErr && oneErr.code !== "23505") {
              throw new Error(oneErr.message);
            }
          }
        } else {
          throw new Error(insertErr.message);
        }
      }
    }

    const syncedIso = new Date().toISOString();
    await supabase
      .from("cex_accounts")
      .update({ last_synced_at: syncedIso })
      .eq("id", accountId)
      .eq("user_id", userId);

    metric("cex.sync", 1, { provider: providerTag, outcome: "success" });
    metric("cex.sync.imported_count", importedCount, { provider: providerTag });

    return NextResponse.json({
      fetched: fetched.length,
      imported: importedCount,
      lastSyncedAt: syncedIso,
      message:
        fetched.length === 0
          ? "Koneksi berhasil, tidak ditemukan histori closed PnL baru dalam rentang waktu tersebut."
          : `Berhasil sinkronisasi ${fetched.length} eksekusi (${importedCount} trade baru ditambahkan).`,
    });
  } catch (err) {
    metric("cex.sync", 1, { provider: providerTag, outcome: "error" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal sinkronisasi dengan API CEX.",
      },
      { status: 400 }
    );
  } finally {
    metric("cex.sync.duration_ms", performance.now() - startedAt, {
      provider: providerTag,
    });
  }
}
