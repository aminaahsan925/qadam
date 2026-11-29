"use client";

import Link from "next/link";
import { motion } from "motion/react";

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0 },
};
const easeOut = [0.22, 1, 0.36, 1] as const;

export default function Landing() {
  return (
    <div className="landing">
      <nav className="masthead" style={{ borderBottom: 0 }}>
        <div className="masthead-bar" style={{ paddingLeft: 0, paddingRight: 0 }}>
          <Link href="/" className="brand-title" style={{ color: "var(--ink)" }}>
            <span className="brand-mark"><span>Q</span></span>
            <span>
              <span className="brand-name">Qadam</span>
              <div className="brand-tag">Opportunity agent</div>
            </span>
          </Link>
          <span />
          <div style={{ display: "flex", gap: 8 }}>
            <Link href="/sign-in" className="btn">Sign in</Link>
            <Link href="/sign-in" className="btn primary">Start — it's free</Link>
          </div>
        </div>
      </nav>

      <section className="landing-hero">
        <motion.div variants={fadeUp} initial="initial" animate="animate" transition={{ duration: 0.6, ease: easeOut }}>
          <div className="kicker">DevFest Builtathon · Multi-step agent</div>
        </motion.div>
        <motion.h1 variants={fadeUp} initial="initial" animate="animate" transition={{ duration: 0.7, delay: 0.05, ease: easeOut }}>
          The agent that <em>applies</em> for you.
        </motion.h1>
        <motion.p
          className="sub"
          variants={fadeUp}
          initial="initial"
          animate="animate"
          transition={{ duration: 0.7, delay: 0.15, ease: easeOut }}
        >
          Qadam (قدم — <em>step</em>) scans 30+ scholarship, fellowship and internship sources every morning,
          matches them to your profile with a transparent rules engine, and auto-prepares a ready-to-submit
          application pack for every one you qualify for. All before you're done with chai.
        </motion.p>
        <motion.div
          className="cta"
          variants={fadeUp}
          initial="initial"
          animate="animate"
          transition={{ duration: 0.7, delay: 0.25, ease: easeOut }}
        >
          <Link href="/sign-in" className="btn primary">Take your first Qadam →</Link>
          <a href="#how" className="btn ghost">How it works</a>
        </motion.div>

        <div className="footprints" aria-hidden>
          <svg viewBox="0 0 1200 44">
            {Array.from({ length: 20 }).map((_, i) => (
              <motion.ellipse
                key={i}
                cx={60 + i * 58}
                cy={i % 2 === 0 ? 14 : 30}
                rx="10"
                ry="5"
                fill="var(--accent)"
                initial={{ opacity: 0, scale: 0.4 }}
                animate={{ opacity: 0.35, scale: 1 }}
                transition={{ duration: 0.35, delay: 0.5 + i * 0.045, ease: easeOut }}
              />
            ))}
          </svg>
        </div>
      </section>

      <section className="landing-sect" id="how">
        <motion.h2
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-20%" }}
          transition={{ duration: 0.6, ease: easeOut }}
        >
          Five parts. One daily loop.
        </motion.h2>
        <p className="sub">
          Qadam runs five specialist agents in a single pipeline, Haiku for cheap parsing, Sonnet for drafting,
          Opus held in reserve. The student sees one feed; underneath, five things happen on their behalf.
        </p>
        <div className="pipeline-row">
          {[
            ["01", "Discover", "Sweeps RSS from Scholars4Dev, Opportunity Desk, Google News, youth boards — daily, at 06:00 UTC."],
            ["02", "Parse", "Normalises each listing into a structured opportunity — type, country, skills, deadline."],
            ["03", "Match", "Rules-first fit score. Every result has a human-readable reason. No hallucinated eligibility."],
            ["04", "Draft", "Writes a personal statement quoting your real achievement and goals. PDF and DOCX."],
            ["05", "Ready", "Queues every eligible pack for you to review. One-click download of all PDFs."],
          ].slice(0, 4).map(([n, title, body], i) => (
            <motion.div
              className="pipe-card"
              key={title as string}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10%" }}
              transition={{ duration: 0.5, delay: i * 0.08, ease: easeOut }}
            >
              <div className="num">{n}</div>
              <h3>{title}</h3>
              <p>{body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="landing-sect">
        <motion.h2
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-20%" }}
          transition={{ duration: 0.6, ease: easeOut }}
        >
          What judges can click right now.
        </motion.h2>
        <ul style={{ display: "grid", gap: 12, margin: 0, padding: 0, listStyle: "none" }}>
          {[
            "Sign-in with Google (demo) or email — lands you in the feed in one click.",
            "30 real curated opportunities, plus live RSS discovery on Vercel.",
            "21 matches scored out of 100 with transparent reasons — no AI hallucination.",
            "Cmd + K opens a Linear-style command palette for every match and agent action.",
            "Auto-apply to all matches, then download every pack as a single .zip.",
            "Urdu voice input on the profile — judges remember this.",
          ].map((item) => (
            <li
              key={item}
              style={{
                padding: "14px 18px",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: 12,
                display: "flex",
                alignItems: "flex-start",
                gap: 12,
                color: "var(--ink-2)",
                fontSize: 15,
              }}
            >
              <span style={{ color: "var(--brand)", fontWeight: 700 }}>✓</span>
              {item}
            </li>
          ))}
        </ul>
        <div style={{ marginTop: 28 }}>
          <Link href="/sign-in" className="btn primary">Enter Qadam →</Link>
        </div>
      </section>

      <footer style={{ paddingTop: 40, color: "var(--muted)", fontSize: 13, borderTop: "1px solid var(--line)" }}>
        Qadam · built for the DevFest Builtathon · <Link href="/sign-in">Sign in</Link>
      </footer>
    </div>
  );
}
