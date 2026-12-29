import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { calculateDualPnl, estimateGrossPnlFromPrices } from "@/lib/pnl";
import { getExchangePreset } from "@/lib/exchanges";
import { VAULT_EXCHANGE_SENTINEL } from "@/lib/vault";
import type { MarginSource, TradeSide, TradeSource } from "@/lib/types";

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

    // Batch import mode (Smart Multi-Paste & CSV — supports multi-CEX in a single batch!)
    if (Array.isArray(body.trades)) {
      if (body.trades.length === 0) {
        return NextResponse.json(
          { error: "Tidak ada baris trade untuk disimpan." },
          { status: 400 }
        );
      }

      const fallbackAccountId = body.accountId ? String(body.accountId) : null;

      // Load user's existing CEX accounts so we can route per-row exchangeId or auto-create missing CEX accounts!
      const { data: existingAccs, error: accErr } = await supabase
        .from("cex_accounts")
        .select("id, exchange_id, exchange_name, account_label")
        .eq("user_id", userId)
        .neq("exchange_id", VAULT_EXCHANGE_SENTINEL);

      if (accErr) {
        return NextResponse.json({ error: accErr.message }, { status: 400 });
      }

      const accountIdByExchange = new Map<string, string>();
      const validAccountIds = new Set<string>();
      for (const acc of existingAccs ?? []) {
        validAccountIds.add(acc.id);
        const slug = String(acc.exchange_id).toLowerCase();
        if (!accountIdByExchange.has(slug)) {
          accountIdByExchange.set(slug, acc.id);
        }
      }

      // Auto-create any CEX referenced in the multi-paste that does not exist yet
      let autoCreatedAccounts = 0;
      const neededExchanges = new Set<string>();
      for (const item of body.trades as Array<Record<string, unknown>>) {
        const rowAccId = item.accountId ? String(item.accountId) : null;
        if (rowAccId && validAccountIds.has(rowAccId)) continue;

        const rowExId = item.exchangeId
          ? String(item.exchangeId).trim().toLowerCase()
          : null;
        if (rowExId && !accountIdByExchange.has(rowExId)) {
          neededExchanges.add(rowExId);
        } else if (
          !rowExId &&
          (!fallbackAccountId || !validAccountIds.has(fallbackAccountId))
        ) {
          neededExchanges.add("bybit");
        }
      }

      for (const exSlug of neededExchanges) {
        const preset = getExchangePreset(exSlug);
        const { data: newAcc, error: createAccErr } = await supabase
          .from("cex_accounts")
          .insert({
            user_id: userId,
            exchange_id: exSlug,
            exchange_name: preset.name,
            account_label: `${preset.name} Auto`,
            color: preset.color,
            default_margin_source: "real",
            default_market_type: "swap",
          })
          .select("id")
          .single();

        if (createAccErr || !newAcc) {
          metric("journal.trades_saved", 1, { source: "csv", outcome: "error" });
          return NextResponse.json(
            {
              error: `Gagal membuat akun ${preset.name}: ${
                createAccErr?.message || "Respons kosong dari database"
              }`,
            },
            { status: 400 }
          );
        }

        accountIdByExchange.set(exSlug, newAcc.id);
        validAccountIds.add(newAcc.id);
        autoCreatedAccounts++;
      }

      // Deduplicate externalTradeIds inside request payload itself
      const batchSeenKeys = new Set<string>();
      const rowsToUpsert: Array<Record<string, unknown>> = [];

      for (const item of body.trades as Array<Record<string, unknown>>) {
        const rowAccId = item.accountId ? String(item.accountId) : null;
        const rowExId = item.exchangeId
          ? String(item.exchangeId).trim().toLowerCase()
          : null;

        const resolvedAccountId =
          (rowAccId && validAccountIds.has(rowAccId) ? rowAccId : null) ??
          (rowExId ? accountIdByExchange.get(rowExId) ?? null : null) ??
          (fallbackAccountId && validAccountIds.has(fallbackAccountId)
            ? fallbackAccountId
            : null) ??
          Array.from(validAccountIds)[0];

        if (!resolvedAccountId) continue;

        const marginSource = (item.marginSource as MarginSource) || "real";
        const grossPnl = Number(item.grossPnl) || 0;
        const feeTotal = Math.max(0, Number(item.feeTotal) || 0);
        const coveragePct =
          item.voucherCoveragePct !== undefined
            ? Number(item.voucherCoveragePct)
            : marginSource === "trial_fund"
              ? 100
              : marginSource === "real"
                ? 0
                : 50;

        const dual = calculateDualPnl({
          grossPnl,
          feeTotal,
          marginSource,
          voucherCoveragePct: coveragePct,
        });

        const symbol = String(item.symbol || "BTC/USDT").toUpperCase();
        const side: TradeSide =
          ((item.side as TradeSide) || "long") === "short" ? "short" : "long";
        const openedAt = item.openedAt
          ? String(item.openedAt)
          : new Date().toISOString();
        const closedAt = item.closedAt ? String(item.closedAt) : openedAt;

        const externalTradeId = item.externalTradeId
          ? String(item.externalTradeId)
          : `fp_${resolvedAccountId}_${symbol}_${side}_${grossPnl.toFixed(2)}_${closedAt.slice(0, 16)}`;

        const dedupeKey = `${resolvedAccountId}::${externalTradeId}`;
        if (batchSeenKeys.has(dedupeKey)) continue;
        batchSeenKeys.add(dedupeKey);

        rowsToUpsert.push({
          user_id: userId,
          account_id: resolvedAccountId,
          voucher_id: body.voucherId || null,
          symbol,
          side,
          status: "closed",
          margin_source: marginSource,
          leverage: Math.max(1, Number(item.leverage) || 10),
          margin_total: Math.max(0, Number(item.marginTotal) || 0),
          margin_real: Math.max(0, Number(item.marginReal) || 0),
          margin_voucher: Math.max(0, Number(item.marginVoucher) || 0),
          voucher_coverage_pct: coveragePct,
          entry_price: item.entryPrice ? Number(item.entryPrice) : null,
          exit_price: item.exitPrice ? Number(item.exitPrice) : null,
          quantity: item.quantity ? Number(item.quantity) : null,
          gross_pnl: grossPnl,
          fee_total: feeTotal,
          raw_net_pnl: dual.rawNetPnl,
          voucher_absorbed_loss: dual.voucherAbsorbedLoss,
          real_net_pnl: dual.realNetPnl,
          notes: item.notes ? String(item.notes).trim() : null,
          source: "csv" as TradeSource,
          external_trade_id: externalTradeId,
          opened_at: openedAt,
          closed_at: closedAt,
        });
      }

      if (rowsToUpsert.length === 0) {
        metric("journal.trades_saved", 1, { source: "csv", outcome: "error" });
        return NextResponse.json(
          { error: "Gagal mencocokkan akun CEX untuk baris trade." },
          { status: 400 }
        );
      }

      // Server-side explicit dedupe (avoids Postgres 42P10 when unique index is partial or missing)
      const candidateExtIds = Array.from(
        new Set(
          rowsToUpsert
            .map((r) => String(r.external_trade_id || ""))
            .filter(Boolean)
        )
      );
      const existingKeys = new Set<string>();
      if (candidateExtIds.length > 0) {
        const { data: existingRows, error: checkErr } = await supabase
          .from("trades")
          .select("account_id, external_trade_id")
          .eq("user_id", userId)
          .in("external_trade_id", candidateExtIds);

        if (checkErr) {
          metric("journal.trades_saved", 1, { source: "csv", outcome: "error" });
          return NextResponse.json({ error: checkErr.message }, { status: 400 });
        }

        for (const row of existingRows ?? []) {
          if (row.account_id && row.external_trade_id) {
            existingKeys.add(`${row.account_id}::${row.external_trade_id}`);
          }
        }
      }

      const rowsToInsert = rowsToUpsert.filter(
        (r) => !existingKeys.has(`${r.account_id}::${r.external_trade_id}`)
      );

      let insertedRows: Array<Record<string, unknown>> = [];
      if (rowsToInsert.length > 0) {
        const { data: batchInserted, error: insertErr } = await supabase
          .from("trades")
          .insert(rowsToInsert)
          .select("*");

        if (!insertErr) {
          insertedRows = batchInserted ?? [];
        } else if (insertErr.code === "23505") {
          // Concurrent duplicate race: insert row-by-row skipping 23505 conflicts
          for (const row of rowsToInsert) {
            const { data: oneRow, error: oneErr } = await supabase
              .from("trades")
              .insert(row)
              .select("*")
              .single();

            if (!oneErr && oneRow) {
              insertedRows.push(oneRow);
            } else if (oneErr && oneErr.code !== "23505") {
              metric("journal.trades_saved", 1, {
                source: "csv",
                outcome: "error",
              });
              return NextResponse.json(
                { error: oneErr.message },
                { status: 400 }
              );
            }
          }
        } else {
          metric("journal.trades_saved", 1, { source: "csv", outcome: "error" });
          return NextResponse.json(
            { error: insertErr.message },
            { status: 400 }
          );
        }
      }

      const insertedCount = insertedRows.length;
      const skippedCount = Math.max(0, body.trades.length - insertedCount);

      metric("journal.trades_saved", Math.max(1, insertedCount), {
        source: "csv",
        outcome: "success",
      });

      return NextResponse.json({
        trades: insertedRows,
        count: insertedCount,
        skippedDuplicates: skippedCount,
        autoCreatedAccounts,
      });
    }

    // Single manual trade entry
    const accountId = String(body.accountId || "");
    if (!accountId) {
      return NextResponse.json(
        { error: "Pilih akun CEX terlebih dahulu." },
        { status: 400 }
      );
    }

    const side: TradeSide = body.side === "short" ? "short" : "long";
    const status = body.status === "open" ? "open" : "closed";
    const marginSource: MarginSource = body.marginSource || "real";
    const leverage = Math.max(1, Number(body.leverage) || 10);
    const marginReal = Math.max(0, Number(body.marginReal) || 0);
    const marginVoucher = Math.max(0, Number(body.marginVoucher) || 0);
    const marginTotal =
      Number(body.marginTotal) > 0
        ? Number(body.marginTotal)
        : marginReal + marginVoucher;

    const entryPrice = body.entryPrice ? Number(body.entryPrice) : null;
    const exitPrice = body.exitPrice ? Number(body.exitPrice) : null;
    const quantity = body.quantity ? Number(body.quantity) : null;

    let grossPnl = 0;
    if (
      body.grossPnl !== undefined &&
      body.grossPnl !== "" &&
      body.grossPnl !== null
    ) {
      grossPnl = Number(body.grossPnl) || 0;
    } else if (status === "closed") {
      grossPnl =
        estimateGrossPnlFromPrices({
          side,
          entryPrice,
          exitPrice,
          quantity,
          marginTotal,
          leverage,
        }) ?? 0;
    }

    const feeTotal = Math.max(0, Number(body.feeTotal) || 0);
    const voucherCoveragePct =
      body.voucherCoveragePct !== undefined
        ? Number(body.voucherCoveragePct)
        : marginSource === "trial_fund"
          ? 100
          : marginSource === "real"
            ? 0
            : 50;

    let profitWithdrawable = true;
    if (body.voucherId) {
      const { data: vData } = await supabase
        .from("vouchers")
        .select("profit_withdrawable, used_amount, amount")
        .eq("id", body.voucherId)
        .eq("user_id", userId)
        .single();
      if (vData) {
        profitWithdrawable = vData.profit_withdrawable;
      }
    }

    const isManualOverride = Boolean(body.isManualPnlOverride);
    const manualRealNetPnl =
      isManualOverride && body.manualRealNetPnl !== undefined
        ? Number(body.manualRealNetPnl)
        : null;

    const dual =
      status === "open"
        ? { rawNetPnl: 0, voucherAbsorbedLoss: 0, realNetPnl: 0 }
        : calculateDualPnl({
            grossPnl,
            feeTotal,
            marginSource,
            marginReal,
            marginVoucher,
            voucherCoveragePct,
            profitWithdrawable,
            isManualOverride,
            manualRealNetPnl,
          });

    const nowIso = new Date().toISOString();
    const openedAt = body.openedAt
      ? new Date(body.openedAt).toISOString()
      : nowIso;
    const closedAt =
      status === "closed"
        ? body.closedAt
          ? new Date(body.closedAt).toISOString()
          : openedAt
        : null;

    const symbol = String(body.symbol || "BTC/USDT")
      .trim()
      .toUpperCase();

    const { data: created, error } = await supabase
      .from("trades")
      .insert({
        user_id: userId,
        account_id: accountId,
        voucher_id: body.voucherId || null,
        symbol,
        side,
        status,
        margin_source: marginSource,
        leverage,
        margin_total: marginTotal,
        margin_real: marginReal,
        margin_voucher: marginVoucher,
        voucher_coverage_pct: voucherCoveragePct,
        entry_price: entryPrice,
        exit_price: exitPrice,
        quantity,
        gross_pnl: grossPnl,
        fee_total: feeTotal,
        raw_net_pnl: dual.rawNetPnl,
        voucher_absorbed_loss: dual.voucherAbsorbedLoss,
        real_net_pnl: dual.realNetPnl,
        is_manual_pnl_override: isManualOverride,
        setup_tag: body.setupTag ? String(body.setupTag).trim() : null,
        emotion_tag: body.emotionTag ? String(body.emotionTag).trim() : null,
        notes: body.notes ? String(body.notes).trim() : null,
        source: "manual",
        opened_at: openedAt,
        closed_at: closedAt,
      })
      .select("*")
      .single();

    if (error) {
      metric("journal.trades_saved", 1, {
        source: "manual",
        margin_source: marginSource,
        outcome: "error",
      });
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    if (body.voucherId && dual.voucherAbsorbedLoss > 0) {
      const { data: vRow } = await supabase
        .from("vouchers")
        .select("amount, used_amount")
        .eq("id", body.voucherId)
        .eq("user_id", userId)
        .single();

      if (vRow) {
        const nextUsed = Math.min(
          Number(vRow.amount),
          (Number(vRow.used_amount) || 0) + dual.voucherAbsorbedLoss
        );
        const nextStatus =
          nextUsed >= Number(vRow.amount) ? "depleted" : "active";
        await supabase
          .from("vouchers")
          .update({ used_amount: nextUsed, status: nextStatus })
          .eq("id", body.voucherId)
          .eq("user_id", userId);
      }
    }

    metric("journal.trades_saved", 1, {
      source: "manual",
      margin_source: marginSource,
      outcome: "success",
    });

    return NextResponse.json({ trade: created });
  } catch (err) {
    metric("journal.trades_saved", 1, { outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  } finally {
    metric("journal.trades_duration_ms", performance.now() - startedAt);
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
      return NextResponse.json({ error: "Missing trade id" }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from("trades")
      .select("*")
      .eq("id", id)
      .eq("user_id", userId)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Trade not found" }, { status: 404 });
    }

    const marginSource: MarginSource =
      body.marginSource ?? existing.margin_source;
    const grossPnl =
      body.grossPnl !== undefined
        ? Number(body.grossPnl)
        : Number(existing.gross_pnl);
    const feeTotal =
      body.feeTotal !== undefined
        ? Math.max(0, Number(body.feeTotal))
        : Number(existing.fee_total);
    const marginReal =
      body.marginReal !== undefined
        ? Math.max(0, Number(body.marginReal))
        : Number(existing.margin_real);
    const marginVoucher =
      body.marginVoucher !== undefined
        ? Math.max(0, Number(body.marginVoucher))
        : Number(existing.margin_voucher);
    const voucherCoveragePct =
      body.voucherCoveragePct !== undefined
        ? Number(body.voucherCoveragePct)
        : marginSource === "trial_fund"
          ? 100
          : marginSource === "real"
            ? 0
            : Number(existing.voucher_coverage_pct) || 50;

    const status = body.status ?? existing.status;

    const dual =
      status === "open"
        ? { rawNetPnl: 0, voucherAbsorbedLoss: 0, realNetPnl: 0 }
        : calculateDualPnl({
            grossPnl,
            feeTotal,
            marginSource,
            marginReal,
            marginVoucher,
            voucherCoveragePct,
          });

    const { data: updated, error: updErr } = await supabase
      .from("trades")
      .update({
        status,
        margin_source: marginSource,
        gross_pnl: grossPnl,
        fee_total: feeTotal,
        margin_real: marginReal,
        margin_voucher: marginVoucher,
        voucher_coverage_pct: voucherCoveragePct,
        raw_net_pnl: dual.rawNetPnl,
        voucher_absorbed_loss: dual.voucherAbsorbedLoss,
        real_net_pnl: dual.realNetPnl,
        exit_price:
          body.exitPrice !== undefined
            ? Number(body.exitPrice)
            : existing.exit_price,
        closed_at:
          status === "closed" && !existing.closed_at
            ? new Date().toISOString()
            : existing.closed_at,
        notes: body.notes !== undefined ? body.notes : existing.notes,
        setup_tag:
          body.setupTag !== undefined ? body.setupTag : existing.setup_tag,
      })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 400 });
    }

    return NextResponse.json({ trade: updated });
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
      .from("trades")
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
