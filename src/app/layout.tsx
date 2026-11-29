import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Khamyabi | Opportunity agent",
  description: "Finds scholarships, fellowships and internships you qualify for, and drafts ready-to-submit applications.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar-inner">
            <Link href="/" className="brand" style={{ color: "var(--ink)" }}>
              <span className="brand-mark">K</span> Khamyabi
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
