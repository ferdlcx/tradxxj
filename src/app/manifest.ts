import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TradxxJ — Multi-CEX & Voucher Trading Journal",
    short_name: "TradxxJ",
    description:
      "Jurnal trading crypto multi-CEX dengan pemisahan Real Wallet PnL vs Bonus Voucher / Trial Fund.",
    start_url: "/",
    display: "standalone",
    background_color: "#070b12",
    theme_color: "#070b12",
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
