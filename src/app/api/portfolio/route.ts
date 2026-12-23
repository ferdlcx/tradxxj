import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  packAssetsForMetadata,
  unpackAssetsFromMetadata,
} from "@/lib/coingecko";
import type { PortfolioAsset } from "@/lib/types";

export async function GET() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const assets = unpackAssetsFromMetadata(
      data.user.user_metadata?.tradxxj_assets_v1
    );
    return NextResponse.json({ assets });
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
    if (!claimsData?.claims?.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as { assets?: PortfolioAsset[] };
    const normalized = unpackAssetsFromMetadata(body.assets ?? []);
    const compact = packAssetsForMetadata(normalized);

    const { error } = await supabase.auth.updateUser({
      data: {
        tradxxj_assets_v1: compact,
      },
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ assets: unpackAssetsFromMetadata(compact) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}
