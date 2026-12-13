import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TradxxJ — Multi-CEX & Voucher Trading Journal",
  description:
    "Jurnal trading crypto multi-CEX (Bybit, Binance, Gate.io, WEEX, dll.) dengan pemisahan Real Wallet PnL vs Bonus Voucher / Trial Fund.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "TradxxJ",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#070b12",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}
    >
      <body className="min-h-full flex flex-col bg-[#070b12] text-slate-100">
        {children}
      </body>
    </html>
  );
}
