"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Phone-only tab bar: the five things a student does, one thumb away. */
const TABS = [
  { href: "/feed", icon: "🏠", label: "Feed" },
  { href: "/check", icon: "🛡️", label: "Check post" },
  { href: "#ask", icon: "💬", label: "Ask" },
  { href: "/applications", icon: "📋", label: "Applied" },
  { href: "/profile", icon: "👤", label: "Me" },
];

export default function BottomNav() {
  const path = usePathname();
  return (
    <nav className="bottom-nav" aria-label="Main">
      {TABS.map((t) =>
        t.href === "#ask" ? (
          <button key={t.href} className="bn-item bn-ask" onClick={() => window.dispatchEvent(new CustomEvent("qadam:ask"))}>
            <span className="bn-icon">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ) : (
          <Link key={t.href} href={t.href} className={`bn-item${path?.startsWith(t.href) ? " active" : ""}`}>
            <span className="bn-icon">{t.icon}</span>
            <span>{t.label}</span>
          </Link>
        ),
      )}
    </nav>
  );
}
