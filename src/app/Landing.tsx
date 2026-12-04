"use client";

import Link from "next/link";
import { motion } from "motion/react";

export default function Landing({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <main className="landing">
      {/* Navigation */}
      <nav className="masthead">
        <div className="masthead-bar">
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span className="brand-mark"><span className="ur">قدم</span></span>
            <div>
              <div className="brand-name">Qadam</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: "8px", marginLeft: "auto" }}>
            {signedIn ? (
              <Link href="/feed" className="btn primary">
                Open feed →
              </Link>
            ) : (
              <>
                <Link href="/sign-in" className="btn">
                  Sign in
                </Link>
                <Link href="/sign-in" className="btn primary">
                  Start
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <motion.section
        className="hero"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6 }}
      >
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.1 }}
        >
          ChatGPT waits for you to ask.
          <br />
          <span style={{ color: "rgba(255,255,255,0.7)" }}>Qadam comes to you.</span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
        >
          Your scholarship agent for Pakistan. Every morning it finds what you qualify for, reminds you before deadlines,
          and catches the fake “pay Rs 3,000 on JazzCash” posts before you lose money. In Urdu, Roman Urdu, Punjabi or English. Set up in 4 taps.
        </motion.p>

        <motion.div
          className="hero-cta"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
        >
          <Link href={signedIn ? "/feed" : "/sign-in"} className="btn primary">
            {signedIn ? "Open feed →" : "Get started →"}
          </Link>
          <Link href="#how" className="btn">
            How it works
          </Link>
        </motion.div>
      </motion.section>

      {/* Why not just ChatGPT? */}
      <section className="wrap why-qadam" aria-label="Why Qadam">
        <h2>Why not just ChatGPT?</h2>
        <div className="why-grid">
          {[
            { icon: "📲", title: "It messages you first", body: "A new match or a deadline in 7 days? Qadam emails you in your language (or sends a WhatsApp, where that's switched on). You don't have to remember to ask." },
            { icon: "🛡️", title: "It catches scams", body: "Forward any Instagram or WhatsApp post. Qadam checks the fee, the link and Google, then tells you: real, or a scam. Every scam a student finds warns everyone." },
            { icon: "🇵🇰", title: "It knows Pakistan", body: "Today's live listings with real deadlines, HEC and domicile rules, and your CGPA. A rules engine decides “you qualify”, so it never guesses." },
          ].map((c, i) => (
            <motion.div key={c.title} className="why-card" initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: 0.45, delay: i * 0.08 }}>
              <div className="why-icon">{c.icon}</div>
              <h3>{c.title}</h3>
              <p>{c.body}</p>
            </motion.div>
          ))}
        </div>
        <table className="vs-table">
          <thead><tr><th /><th>ChatGPT</th><th>Qadam</th></tr></thead>
          <tbody>
            {[
              ["Who starts?", "You ask, every time", "It finds and tells you"],
              ["Deadlines", "Often out of date", "Live, checked daily"],
              ["“Do I qualify?”", "Can guess wrong", "Rule-checked vs your profile"],
              ["Scam posts", "No warning", "Fact-checked + community alerts"],
              ["Remembers you", "Starts over", "Tracks every application"],
              ["Reaches you", "Only in the app", "Email (+ WhatsApp)"],
            ].map(([k, a, b]) => (
              <tr key={k}><th>{k}</th><td>{a}</td><td><b>✓ {b}</b></td></tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Line divider */}
      <div className="line-divider" />

      {/* Stats */}
      <section className="wrap">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "24px", textAlign: "center" }}>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            viewport={{ once: true }}
          >
            <div style={{ fontSize: "36px", fontWeight: 700, color: "#000" }}>100+</div>
            <div style={{ color: "#666666", fontSize: "14px", marginTop: "8px" }}>Live listings checked every sweep</div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1 }}
            viewport={{ once: true }}
          >
            <div style={{ fontSize: "36px", fontWeight: 700, color: "#000" }}>0</div>
            <div style={{ color: "#666666", fontSize: "14px", marginTop: "8px" }}>Invented eligibility claims — every “you qualify” has a rule behind it</div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2 }}
            viewport={{ once: true }}
          >
            <div style={{ fontSize: "36px", fontWeight: 700, color: "#000" }}>5 mins</div>
            <div style={{ color: "#666666", fontSize: "14px", marginTop: "8px" }}>From discovery to a plan you can follow</div>
          </motion.div>
        </div>
      </section>

      {/* Line divider */}
      <div className="line-divider" />

      {/* How it works */}
      <section id="how" className="wrap" style={{ background: "#f5f5f5", margin: "60px -24px 0", padding: "60px 24px" }}>
        <motion.h2
          style={{ textAlign: "center", marginBottom: "12px" }}
          initial={{ opacity: 0, y: -20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          viewport={{ once: true }}
        >
          How it works
        </motion.h2>
        <motion.p
          style={{ textAlign: "center", maxWidth: "600px", margin: "0 auto 48px" }}
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          viewport={{ once: true }}
        >
          Six AI agents working together to find, match, and prepare your applications.
        </motion.p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "24px" }}>
          {[
            { num: "01", name: "Scout", desc: "Sweeps 7 live feeds in parallel" },
            { num: "02", name: "Curator", desc: "Merges duplicates, drops closed calls" },
            { num: "03", name: "Matcher", desc: "Scores fit 0–100 with stated reasons" },
            { num: "04", name: "Strategist", desc: "Prioritises fit × deadline urgency" },
            { num: "05", name: "Scribe", desc: "Plans each statement with Gemini" },
            { num: "06", name: "Courier", desc: "Packs PDFs, ready to submit" },
          ].map((agent, i) => (
            <motion.div
              key={agent.num}
              className="card agent-card"
              initial={{ opacity: 0, y: 32, scale: 0.92 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              whileHover={{ y: -8, boxShadow: "0 24px 48px rgba(0,0,0,0.12)" }}
              transition={{
                duration: 0.5,
                delay: i * 0.12,
                type: "spring",
                stiffness: 100,
                damping: 15
              }}
              viewport={{ once: true }}
              style={{ cursor: "pointer", position: "relative" }}
            >
              {/* Hover glow effect */}
              <motion.div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "12px",
                  background: "linear-gradient(135deg, rgba(0,0,0,0.05) 0%, rgba(0,0,0,0) 100%)",
                  opacity: 0,
                  pointerEvents: "none",
                }}
                whileHover={{ opacity: 1 }}
                transition={{ duration: 0.3 }}
              />

              {/* Number with animation */}
              <motion.div
                style={{
                  fontSize: "32px",
                  fontWeight: 700,
                  color: "#000",
                  marginBottom: "16px",
                  position: "relative",
                  zIndex: 1,
                }}
                whileHover={{ scale: 1.15, color: "#1a1a1a" }}
                transition={{ type: "spring", stiffness: 200 }}
              >
                {agent.num}
              </motion.div>

              {/* Agent name */}
              <h4 style={{ marginBottom: "8px", position: "relative", zIndex: 1 }}>{agent.name}</h4>

              {/* Description with staggered fade */}
              <motion.p
                style={{ fontSize: "13px", color: "#999999", position: "relative", zIndex: 1 }}
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                transition={{ duration: 0.5, delay: i * 0.12 + 0.2 }}
                viewport={{ once: true }}
              >
                {agent.desc}
              </motion.p>

              {/* Accent dot */}
              <motion.div
                style={{
                  position: "absolute",
                  top: 20,
                  right: 20,
                  width: "4px",
                  height: "4px",
                  background: "#000",
                  borderRadius: "50%",
                  opacity: 0.3,
                  zIndex: 0,
                }}
                whileHover={{ opacity: 1, scale: 1.5 }}
                transition={{ duration: 0.3 }}
              />
            </motion.div>
          ))}
        </div>
      </section>

      {/* Line divider */}
      <div className="line-divider" />

      {/* Features */}
      <section className="wrap">
        <h2 style={{ textAlign: "center", marginBottom: "12px" }}>Everything you need</h2>
        <p style={{ textAlign: "center", maxWidth: "600px", margin: "0 auto 48px" }}>
          Built for Pakistani students.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "32px", alignItems: "center" }}>
          <ul className="check-list">
            {[
              "Daily opportunity discovery from real sources",
              "Rules-based eligibility checking (no hallucinations)",
              "One-click application pack: statement plan, checklist, PDF",
              "Conversational onboarding in Urdu/English",
              "Interview preparation with AI coaching",
              "Multi-agent backend that actually works",
            ].map((feature, i) => (
              <motion.li
                key={i}
                initial={{ opacity: 0, x: -20 }}
                whileInView={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.4, delay: i * 0.05 }}
                viewport={{ once: true }}
              >
                {feature}
              </motion.li>
            ))}
          </ul>
          <motion.div
            className="card"
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            viewport={{ once: true }}
            style={{
              background: "linear-gradient(135deg, #000 0%, #1a1a1a 100%)",
              color: "#fff",
              border: "none",
              padding: "40px",
              textAlign: "center",
            }}
          >
            <div style={{ fontSize: "36px", fontWeight: 700, marginBottom: "16px" }}>Built to win</div>
            <p style={{ color: "rgba(255,255,255,0.7)", marginBottom: "24px" }}>
              Premium minimalist design. Sophisticated motion. Real multi-agent AI.
            </p>
            <Link href="/sign-in" className="btn primary">
              Start for free
            </Link>
          </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ borderTop: "1px solid #d9d9d9", padding: "40px 24px", textAlign: "center", color: "#999999", fontSize: "13px" }}>
        <p>Qadam · Built with Google Gemini for the Google DevFest Builtathon 2026</p>
      </footer>
    </main>
  );
}
