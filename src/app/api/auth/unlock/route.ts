import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";

function safeCompareKey(submitted: string, expected: string): boolean {
  const a = createHash("sha256").update(submitted).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const submittedKey = String(body.accessKey ?? "").trim();

    const expectedKey = process.env.APP_ACCESS_KEY;
    const ownerEmail = process.env.VAULT_OWNER_EMAIL;
    const ownerPassword = process.env.VAULT_OWNER_PASSWORD;

    if (!expectedKey || !ownerEmail || !ownerPassword) {
      return NextResponse.json(
        { error: "Konfigurasi Private Key server belum lengkap." },
        { status: 500 }
      );
    }

    if (!submittedKey || !safeCompareKey(submittedKey, expectedKey)) {
      await new Promise((r) => setTimeout(r, 350));
      metric("auth.unlock", 1, { outcome: "invalid_key" });
      return NextResponse.json(
        { error: "Private Key salah." },
        { status: 401 }
      );
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({
      email: ownerEmail,
      password: ownerPassword,
    });

    if (error) {
      metric("auth.unlock", 1, { outcome: "error" });
      return NextResponse.json(
        { error: `Gagal membuka sesi database: ${error.message}` },
        { status: 500 }
      );
    }

    metric("auth.unlock", 1, { outcome: "success" });
    return NextResponse.json({ ok: true });
  } catch (err) {
    metric("auth.unlock", 1, { outcome: "error" });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error" },
      { status: 500 }
    );
  }
}
