import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TradxxJ — Multi-CEX & Voucher Ledger",
    short_name: "TradxxJ",
    description:
      "Buku besar jurnal trading crypto multi-CEX dengan pemisahan Real Wallet PnL vs Bonus Voucher.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#0F766E",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
