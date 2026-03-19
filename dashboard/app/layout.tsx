import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "commodities-bot dashboard",
  description: "Alpha Vantage commodities mean reversion paper trading dashboard",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
