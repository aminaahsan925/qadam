"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import YourData from "./YourData";
import ProfileForm from "./ProfileForm";
import Palette from "../Palette";
import Chat from "../Chat";
import type { Session } from "@/lib/auth";
import type { Profile } from "@/lib/types";
import { forgetOfflinePages } from "@/lib/offline";

export default function ProfileShell({ session, initial }: { session: Session; initial: Profile }) {
  const router = useRouter();
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  async function signOut() {
    await forgetOfflinePages();
    await fetch("/api/auth", { method: "POST", body: JSON.stringify({ action: "signout" }), headers: { "content-type": "application/json" } });
    router.push("/");
  }
  const initials = session.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <>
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
            <button className="topbar-user" onClick={() => { if (confirm("Sign out of Qadam?")) void signOut(); }} title="Sign out">
              <span className="avatar">{initials}</span>
              <span>{session.name.split(" ")[0]}</span>
            </button>
          </div>
        </div>
      </header>
      <Chat />
      <motion.main
        className="wrap"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="profile-links">
          <Link className="btn sm" href="/reminders">🔔 WhatsApp &amp; email alerts</Link>
          <Link className="btn sm" href="/applications">📋 My applications</Link>
          <button className="btn sm ghost" onClick={() => { if (confirm("Sign out of Qadam?")) void signOut(); }}>Sign out</button>
        </div>
        <section className="lead" style={{ maxWidth: 680, marginBottom: 20 }}>
          <div className="kicker">Step 01 · Your profile</div>
          <h1>Tell the agent <em>about you.</em></h1>
          <p>
            Everything here feeds the matching engine. Be specific — a concrete achievement in your own words
            becomes the strongest line in every application the agent drafts.
          </p>
        </section>
        <ProfileForm initial={initial} />
        <YourData email={session.email} />
      </motion.main>
    </>
  );
}
