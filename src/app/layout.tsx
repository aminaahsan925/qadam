import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Inter, Fraunces } from "next/font/google";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], display: "swap", variable: "--font-fraunces", weight: "variable", axes: ["SOFT", "opsz"] });

export const metadata: Metadata = {
  title: "Qadam · The agent that applies for you",
  description: "Qadam sweeps live scholarship and fellowship feeds every day, matches them to a Pakistani student's profile with transparent rules, and prepares a ready-to-submit application for each fit.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <head>
        <style>{`
          :root {
            --sans: ${inter.style.fontFamily}, ui-sans-serif, system-ui, sans-serif;
            --serif: ${fraunces.style.fontFamily}, ui-serif, Georgia, serif;
          }
        `}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
