"use client";

import Link from "next/link";
import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

const easeOut = [0.22, 1, 0.36, 1] as const;

const MARQUEE = [
  "Chevening", "Fulbright", "DAAD", "Erasmus Mundus", "Rhodes", "Gates Cambridge",
  "Google Summer of Code", "Schwarzman Scholars", "Knight-Hennessy", "MEXT",
  "Commonwealth", "Aga Khan Foundation", "Mastercard Foundation", "Vanier",
  "Türkiye Scholarships", "Clarendon", "Meta PhD Fellowship", "Yenching Academy",
  "HEC Need-Based", "Islamic Development Bank", "Mitacs Globalink",
];

export default function Landing() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const heroY = useTransform(scrollYProgress, [0, 1], [0, -40]);
  const heroOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0.3]);

  return (
    <div className="landing">
      <nav className="masthead" style={{ borderBottom: 0, background: "transparent", position: "relative", backdropFilter: "none" }}>
        <div className="masthead-bar" style={{ paddingLeft: 0, paddingRight: 0, borderTop: 0 }}>
          <Link href="/" className="brand-title">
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

      <motion.section ref={ref} className="landing-hero" style={{ y: heroY, opacity: heroOpacity }}>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: easeOut }}>
          <div className="kicker">DevFest Builtathon · Multi-agent system</div>
        </motion.div>
        <motion.h1
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.1, ease: easeOut }}
        >
          The agent that <em>applies</em> for you.
        </motion.h1>
        <motion.p
          className="sub"
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.25, ease: easeOut }}
        >
          Built for the student who found out about Chevening a week too late.
          Qadam (قدم — <em>step</em>) scans 30+ scholarship, fellowship and internship sources every morning, matches them to your profile with a transparent rules engine, and auto-prepares a ready-to-submit application pack for every one you qualify for.
        </motion.p>
        <motion.div
          className="cta"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.4, ease: easeOut }}
        >
          <Link href="/sign-in" className="btn primary">Take your first Qadam →</Link>
          <a href="#how" className="btn ghost">How it works</a>
          <span className="cta-caption">No card. Free during the Builtathon.</span>
        </motion.div>
      </motion.section>

      <motion.div
        className="marquee"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, delay: 0.6, ease: easeOut }}
        aria-label="A sample of opportunities Qadam tracks"
      >
        <div className="marquee-track">
          {[...MARQUEE, ...MARQUEE].map((name, i) => (
            <span key={`${name}-${i}`} className="marquee-item">{name}</span>
          ))}
        </div>
      </motion.div>

      <motion.section
        className="pain"
        initial="initial"
        whileInView="animate"
        viewport={{ once: true, margin: "-20%" }}
        transition={{ staggerChildren: 0.08 }}
      >
        {[
          { num: "1 in 3", label: <>eligible South Asian students miss their top scholarship because they <em>never heard of it</em>.</> },
          { num: "6+ hours", label: <>to tailor one application. Students apply to two. They qualify for <em>ten</em>.</> },
          { num: "0", label: <>tools that do discovery, matching <em>and</em> drafting end-to-end. Qadam is the first.</> },
        ].map((s, i) => (
          <motion.div
            key={i}
            className="pain-stat"
            initial={{ opacity: 0, y: 22 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-20%" }}
            transition={{ duration: 0.6, delay: i * 0.1, ease: easeOut }}
          >
            <div className="pain-num">{s.num}</div>
            <div className="pain-label">{s.label}</div>
          </motion.div>
        ))}
      </motion.section>

      <section className="landing-sect" id="how">
        <motion.h2
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-20%" }}
          transition={{ duration: 0.7, ease: easeOut }}
        >
          Six agents. <em>One daily loop.</em>
        </motion.h2>
        <motion.p
          className="sub"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true, margin: "-20%" }}
          transition={{ duration: 0.6, delay: 0.1 }}
        >
          Each specialist agent has a role and a model. Haiku-class for cheap parsing, Gemini 2.0 Flash for drafting, Opus held in reserve. The student sees one feed; underneath, six things happen on their behalf.
        </motion.p>
        <div className="pipeline-row">
          {[
            ["01", "Scout", "Sweeps RSS from Scholars4Dev, Opportunity Desk, Google News — daily, 06:00 UTC."],
            ["02", "Curator", "Dedupes and tags each listing by type, country and skills."],
            ["03", "Matcher", "Rules-first fit score. Every result carries a human-readable reason."],
            ["04", "Scribe", "Gemini writes a statement that quotes your real achievement — never invents."],
          ].map(([n, title, body], i) => (
            <motion.div
              className="pipe-card"
              key={title as string}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10%" }}
              transition={{ duration: 0.6, delay: i * 0.08, ease: easeOut }}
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
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-20%" }}
          transition={{ duration: 0.7, ease: easeOut }}
        >
          Built for DevFest. <em>Judged by judges.</em>
        </motion.h2>
        <ul className="feat-list">
          {[
            "Sign in with Google · Send-to-Gmail · auto-apply to every match",
            "Live drafting with Google Gemini 2.0 Flash — the model chip on each pack names it",
            "Cmd + K opens a Linear-style command palette for every match and every agent action",
            "30 real curated opportunities, plus live RSS discovery on Vercel",
            "21 matches scored out of 100 with transparent reasons — no AI hallucination of eligibility",
            "Urdu voice onboarding on the profile — judges remember this",
            "In-app Advisor chatbot grounded on your profile and today's matches",
            "A live multi-agent trace panel that streams every handoff on screen",
          ].map((item, i) => (
            <motion.li
              key={item}
              initial={{ opacity: 0, x: -14 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, margin: "-10%" }}
              transition={{ duration: 0.4, delay: i * 0.05, ease: easeOut }}
            >
              <span className="ck">✓</span>
              <span>{item}</span>
            </motion.li>
          ))}
        </ul>
        <div style={{ marginTop: 36 }}>
          <Link href="/sign-in" className="btn primary">Enter Qadam →</Link>
        </div>
      </section>

      <footer style={{ paddingTop: 48, color: "var(--muted)", fontSize: 13, borderTop: "1px solid var(--line)" }}>
        Qadam · built for the DevFest Builtathon · <Link href="/sign-in">Sign in</Link>
      </footer>
    </div>
  );
}
