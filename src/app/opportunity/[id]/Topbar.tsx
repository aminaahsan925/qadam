"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Palette from "../../Palette";
import Chat from "../../Chat";
import type { Session } from "@/lib/auth";
import { forgetOfflinePages } from "@/lib/offline";

export default function Topbar({ session }: { session: Session }) {
  const router = useRouter();
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  async function signOut() {
    await forgetOfflinePages();
    await fetch("/api/auth", { method: "POST", body: JSON.stringify({ action: "signout" }), headers: { "content-type": "application/json" } });
    router.push("/");
  }
  const initials = session.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <header className="masthead">
      <div className="masthead-top">
        <div className="masthead-top-l"><span>Vol. I · Edition 001</span><span className="muted" suppressHydrationWarning>{today}</span></div>
        <div className="masthead-top-r"><span className="live">Agent online</span><span className="muted">Daily sweep at 06:00 UTC</span></div>
      </div>
      <div className="masthead-bar">
        <Link href="/feed" className="brand-title" style={{ color: "var(--ink)" }}>
          <span className="brand-mark"><span className="ur">قدم</span></span>
          <span>
            <span className="brand-name">Qadam</span>
            <div className="brand-tag">Opportunity agent</div>
          </span>
        </Link>
        <Palette />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <nav className="nav">
            <Link href="/feed">Feed</Link>
            <Link href="/applications">Applications</Link>
            <Link href="/profile">Profile</Link>
          </nav>
          <Link className="topbar-user" href="/profile" title="Your profile">
            <span className="avatar">{initials}</span>
            <span>{session.name.split(" ")[0]}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
