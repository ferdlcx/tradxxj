# TradxxJ — Multi-CEX & Voucher-Aware Trading Journal

Jurnal trading crypto berbasis **Next.js 16 PWA + Supabase (PostgreSQL + RLS) + Vercel**, dirancang khusus untuk trader yang aktif di **5+ CEX** (Bybit, Binance, Gate.io, WEEX, Bitget, MEXC, OKX, BingX, dll.) dengan kombinasi **Uang Asli (Real Margin)** dan **Bonus Voucher / Trial Fund**.

## Fitur Utama

- **Dual-PnL Engine (`Real Wallet PnL` vs `Pure Skill PnL`)**:
  - **Trial Fund (100% Voucher):** Jika posisi *loss*, saldo uang asli tercatat rugi `$0.00` (ditanggung voucher), sementara performa *Pure Skill* tetap mencatat *raw loss* untuk evaluasi strategi. Jika *profit*, keuntungan cair langsung masuk ke *Real Wallet PnL*.
  - **Loss Deduction / Fee Rebate / Mixed Margin:** Mendukung potongan persentase *loss* atau *fee* sesuai skema promo tiap CEX, lengkap dengan opsi *manual override*.
- **Multi-CEX Tanpa Batas:** Tambah banyak akun per exchange (misal `Bybit Main` vs `WEEX Bonus #1`), lengkap dengan filter cepat lintas CEX.
- **3 Mode Input Fleksibel:**
  1. **Quick Journal Input** (5 detik dari HP/PC).
  2. **Universal CSV Importer** (otomatis mendeteksi kolom Closed PnL / Trade History + bisa ubah tag margin per baris sebelum disimpan).
  3. **Auto-Sync Read-Only API** (CCXT + dedicated WEEX V2 Contract HMAC connector, dienkripsi AES-256-GCM di sisi server).
- **PWA Mobile & Desktop:** Bisa langsung di-*install* ke *Home Screen* Android/iOS maupun dibuka di PC.

## Environment Variables

Salin `.env.example` ke `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your_key
ENCRYPTION_SECRET=64_hex_chars_for_aes_256_gcm
```
