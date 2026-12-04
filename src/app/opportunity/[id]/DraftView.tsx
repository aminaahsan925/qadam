"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import PrepPlan from "./PrepPlan";
import DocReview from "./DocReview";
import ApplyChecklist from "./ApplyChecklist";
import Progress from "@/app/Progress";

interface Pack {
  opportunity: { id: string; title: string; org: string; deadline: string | null; applyUrl: string; deadlineNote?: string; lastVerifiedAt?: string };
  statement: string;
  documents: { name: string; status: "ready" | "upload needed" }[];
  checklist: string[];
  generatedBy: "template" | "gemini";
}
interface Response {
  match: { eligible: boolean; score: number; reasons: string[]; blockers: string[]; daysLeft: number | null };
  pack: Pack;
  aiError: string | null;
  generatedBy: "template" | "gemini";
}

type Step = "discover" | "match" | "draft" | "ready";
const STEPS: { key: Step; label: string; desc: string }[] = [
  { key: "discover", label: "Discover", desc: "Opportunity found" },
  { key: "match", label: "Match", desc: "Eligibility checked" },
  { key: "draft", label: "Plan", desc: "Statement planned" },
  { key: "ready", label: "Ready", desc: "Review and submit" },
];

const MODEL_LABEL: Record<Response["generatedBy"], string> = {
  gemini: "Plan by Google Gemini",
  template: "Plan from your profile",
};

const easeOut = [0.22, 1, 0.36, 1] as const;

export default function DraftView({ id }: { id: string }) {
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("discover");
  const [copied, setCopied] = useState(false);
  const [refining, setRefining] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStep("discover");
      await new Promise((r) => setTimeout(r, 250));
      setStep("match");
      const res = await fetch(`/api/draft/${id}?fast=1`);
      const json = await res.json();
      if (cancelled) return;
      if (!res.ok) {
        setError(json.blockers ? json.blockers.join(". ") : json.error ?? "Something went wrong");
        return;
      }
      setStep("draft");
      await new Promise((r) => setTimeout(r, 200));
      if (cancelled) return;
      setData(json);
      setStep("ready");
      if (json.generatedBy === "template" && !json.cached) {
        // Show the page now; Gemini's sharper plan replaces the profile plan when it's ready.
        setRefining(true);
        const better = await fetch(`/api/draft/${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (cancelled) return;
        setRefining(false);
        if (better?.generatedBy === "gemini") setData(better);
      }
    })().catch((e) => !cancelled && setError(String(e)));
    return () => { cancelled = true; };
  }, [id]);

  const stepIndex = STEPS.findIndex((s) => s.key === step);

  const gmailHref = useMemo(() => {
    if (!data) return "";
    const subject = encodeURIComponent(`My application draft — ${data.pack.opportunity.title}`);
    const body = encodeURIComponent(
      `I prepared this application with Qadam. Submit on: ${data.pack.opportunity.applyUrl}\n\nDeadline: ${data.pack.opportunity.deadline ?? data.pack.opportunity.deadlineNote ?? "not announced"}\n\n--- STATEMENT PLAN ---\n\n${data.pack.statement}\n\n--- CHECKLIST ---\n${data.pack.checklist.map((c) => `• ${c}`).join("\n")}\n\nDownload the PDF: ${location.origin}/api/draft/${id}?format=pdf\n`,
    );
    return `https://mail.google.com/mail/?view=cm&fs=1&tf=cm&su=${subject}&body=${body}`;
  }, [data, id]);

  return (
    <motion.main
      className="wrap"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: easeOut }}
    >
      <Link className="back" href="/feed">← Back to the feed</Link>
      <ol className="timeline-steps" aria-label="Agent progress">
        {STEPS.map((s, i) => (
          <li key={s.key} className={i <= stepIndex ? "done" : ""}>
            <b>{s.label}</b>
            <span>{s.desc}</span>
          </li>
        ))}
      </ol>

      {error && <div className="banner danger">{error}</div>}
      {!data && !error && <div className="empty">Agent is preparing your plan…</div>}

      <AnimatePresence>
        {data && (
          <motion.div
            key="draft"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: easeOut }}
          >
            <section className="panel opp-head">
              <div className="org">{data.pack.opportunity.org}</div>
              <h1>{data.pack.opportunity.title}</h1>
              <div className="tags" style={{ marginTop: 10 }}>
                <span className="tag type">Fit {data.match.score}/100</span>
                {data.match.daysLeft !== null ? (
                  <span className={data.match.daysLeft <= 14 ? "tag danger" : "tag warn"}>{data.match.daysLeft} days left</span>
                ) : (
                  <span className="tag">No date announced</span>
                )}
                {data.pack.opportunity.lastVerifiedAt && <span className="tag" title="Facts checked on the official page on this date">Checked {data.pack.opportunity.lastVerifiedAt}</span>}
                <span className={`tag ${data.generatedBy !== "template" ? "type" : ""}`}>{MODEL_LABEL[data.generatedBy]}</span>
              </div>
              {data.pack.opportunity.deadlineNote && <p className="deadline-note">{data.pack.opportunity.deadlineNote}</p>}
              <p className="muted verify-note">Always confirm the deadline and eligibility on the <a href={data.pack.opportunity.applyUrl} target="_blank" rel="noreferrer">official page</a> before you apply.</p>
              {data.match.reasons.length > 0 && (
                <ul className="reasons" style={{ marginTop: 14 }}>
                  {data.match.reasons.map((r) => <li key={r}>{r}</li>)}
                </ul>
              )}
            </section>

            {refining && (
              <div className="banner" style={{ marginTop: 14 }}>
                <Progress steps={["Gemini is sharpening your statement plan…", "Tailoring each prompt to this programme…", "Almost there…"]} every={5000} />
              </div>
            )}
            {!refining && data.aiError && (
              <div className="banner warn" style={{ marginTop: 14 }}>
                The AI coach was unavailable, so this plan comes straight from your profile — {data.aiError}.
              </div>
            )}
            <div className="banner ok" style={{ marginTop: 14 }}>
              <b>Your application pack is ready.</b>&nbsp; Qadam plans your statement from your real facts but never writes it for you: panels reject AI-written essays. Write it in your own words from the plan, attach the documents, then submit on the official site.
            </div>

            <div style={{ marginTop: 20 }}><PrepPlan id={id} /></div>

            <div className="split" style={{ marginTop: 20 }}>
              <section className="panel" id="statement">
                <div className="sec" style={{ marginTop: 0, marginBottom: 14 }}>
                  <h2>Your statement plan</h2>
                  <div className="ruled" />
                  <button
                    className="btn ghost"
                    onClick={async () => {
                      await navigator.clipboard.writeText(data.pack.statement);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                  >
                    {copied ? "✓ Copied" : "Copy plan"}
                  </button>
                </div>
                <div className="small muted" style={{ marginBottom: 10 }}>Prompt: {data.pack.opportunity.title} application</div>
                <div className="statement">{data.pack.statement}</div>
                <div className="actions" style={{ marginTop: 20 }}>
                  <a className="btn primary" href={`/api/draft/${id}?format=pdf`}>Download PDF</a>
                  <a className="btn" href={`/api/draft/${id}?format=docx`}>Download DOCX</a>
                  <a className="btn" href={gmailHref} target="_blank" rel="noreferrer" title="Emails the plan and checklist to yourself">
                    ✉ Send to Gmail
                  </a>
                  <a className="btn ghost" href={data.pack.opportunity.applyUrl} target="_blank" rel="noreferrer">Open official site ↗</a>
                </div>
              </section>

              <aside style={{ display: "grid", gap: 14 }}>
                <section className="panel">
                  <h3 style={{ fontFamily: "var(--serif)", fontWeight: 500, fontSize: 18, marginBottom: 10 }}>Documents</h3>
                  <ul className="doc-list">
                    {data.pack.documents.map((d) => (
                      <li key={d.name}>
                        <span style={{ color: "var(--ink)" }}>{d.name}</span>
                        <span className={d.status === "ready" ? "tag type" : "tag warn"}>{d.status}</span>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="panel" style={{ background: "linear-gradient(135deg, color-mix(in srgb, var(--brand) 8%, var(--paper)), color-mix(in srgb, var(--accent) 6%, var(--paper)))", borderColor: "var(--line-2)" }}>
                  <div className="kicker">Interview prep</div>
                  <h3 style={{ fontFamily: "var(--serif)", fontWeight: 500, fontSize: 18, marginTop: 6 }}>Practice with Qadam</h3>
                  <p style={{ marginTop: 8, color: "var(--ink-2)", fontSize: 14, lineHeight: 1.5 }}>Use voice or text to answer interview questions about this opportunity. Qadam scores your responses in real-time.</p>
                  <Link href={`/rehearse/${id}`} className="btn accent" style={{ marginTop: 12, display: "inline-block" }}>Start rehearsal →</Link>
                </section>
                <section className="panel">
                  <h3 style={{ fontFamily: "var(--serif)", fontWeight: 500, fontSize: 18, marginBottom: 10 }}>Before you submit</h3>
                  <ul className="reasons">
                    {data.pack.checklist.map((c) => <li key={c}>{c}</li>)}
                  </ul>
                </section>
              </aside>
            </div>

            <div style={{ marginTop: 20 }}><DocReview oppId={id} /></div>
            <div style={{ marginTop: 20 }}>
              <ApplyChecklist
                oppId={id}
                title={data.pack.opportunity.title}
                org={data.pack.opportunity.org}
                deadline={data.pack.opportunity.deadline}
                applyUrl={data.pack.opportunity.applyUrl}
                documents={data.pack.documents.map((d) => d.name)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.main>
  );
}
