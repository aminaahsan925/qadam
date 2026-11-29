import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Inter, Fraunces } from "next/font/google";
import "./globals.css";
import Palette from "./Palette";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], display: "swap", variable: "--font-fraunces", weight: "variable", axes: ["SOFT", "opsz"] });

export const metadata: Metadata = {
  title: "Qadam · Opportunity agent",
  description: "An AI agent that discovers scholarships, fellowships and internships daily, matches them to your profile, and auto-prepares a ready-to-submit application for each.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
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
        <header className="masthead">
          <div className="masthead-top">
            <div className="masthead-top-l">
              <span>Vol. I · Edition 001</span>
              <span className="muted">{today}</span>
            </div>
            <div className="masthead-top-r">
              <span className="live">Agent online</span>
              <span className="muted">Daily sweep at 06:00 UTC</span>
            </div>
          </div>
          <div className="masthead-bar">
            <Link href="/" className="brand-title">
              <span className="brand-mark"><span>Q</span></span>
              <span>
                <span className="brand-name">Qadam</span>
                <div className="brand-tag">Opportunity agent</div>
              </span>
            </Link>
            <Palette />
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
