import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kuku · Promo Studio",
  description: "Inspect source-backed promo cuts from timestamped screenplays.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
