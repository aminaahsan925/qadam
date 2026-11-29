import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Inter, Fraunces } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});
const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-fraunces",
  weight: "variable",
  axes: ["SOFT", "opsz"],
});

export const metadata: Metadata = {
  title: "Khamyabi · Opportunity agent",
  description: "An AI agent that finds scholarships, fellowships and internships you qualify for, and drafts ready-to-submit applications.",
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
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="brand" style={{ color: "var(--ink)" }}>
              <span className="brand-mark">K</span>
              <span>Khamyabi</span>
            </Link>
            <nav className="nav">
              <Link href="/">Feed</Link>
              <Link href="/profile">Profile</Link>
            </nav>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
