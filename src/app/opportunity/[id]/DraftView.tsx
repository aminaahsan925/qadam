"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Pack {
  opportunity: { id: string; title: string; org: string; deadline: string | null; applyUrl: string };
  statement: string;
  documents: { name: string; status: "ready" | "upload needed" }[];
  checklist: string[];
  generatedBy: "template" | "claude";
}
interface Response {
  match: { eligible: boolean; score: number; reasons: string[]; blockers: string[]; daysLeft: number | null };
  pack: Pack;
  aiError: string | null;
}

type Step = "discover" | "match" | "draft" | "ready";
const STEPS: { key: Step; label: string; desc: string }[] = [
  { key: "discover", label: "Discover", desc: "Opportunity found" },
  { key: "match", label: "Match", desc: "Eligibility checked" },
  { key: "draft", label: "Draft", desc: "Statement written" },
  { key: "ready", label: "Ready", desc: "Review and submit" },
];

export default function DraftView({ id }: { id: string }) {
  const [data, setData] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("discover");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStep("discover");
      await new Promise((r) => setTimeout(r, 250));
      setStep("match");
      const res = await fetch(`/api/draft/${id}`);
      const json = await res.json();
      if (cancelled) return;
      if (!res.ok) {
        setError(json.blockers ? json.blockers.join(". ") : json.error ?? "Something went wrong");
        return;
      }
      setStep("draft");
      await new Promise((r) => setTimeout(r, 350));
      if (cancelled) return;
      setData(json);
      setStep("ready");
    })().catch((e) => !cancelled && setError(String(e)));
    return () => { cancelled = true; };
  }, [id]);

  const stepIndex = STEPS.findIndex((s) => s.key === step);

  return (
    <main className="wrap">
      <Link className="back" href="/">← Back to the feed</Link>
      <ol className="timeline-steps" aria-label="Agent progress">
        {STEPS.map((s, i) => (
          <li key={s.key} className={i <= stepIndex ? "done" : ""}>
            <b><span className="num">{i + 1}</span>{s.label}</b>
            <span>{s.desc}</span>
          </li>
        ))}
      </ol>

      {error && <div className="banner danger">{error}</div>}
      {!data && !error && <div className="panel empty">Agent is drafting your application…</div>}

      {data && (
        <>
          <section className="panel opp-head">
            <div className="org">{data.pack.opportunity.org}</div>
            <h1>{data.pack.opportunity.title}</h1>
            <div className="tags">
              <span className="tag type">Fit {data.match.score}/100</span>
              {data.match.daysLeft !== null ? (
                <span className={data.match.daysLeft <= 14 ? "tag danger" : "tag warn"}>{data.match.daysLeft} days left</span>
              ) : (
                <span className="tag">Rolling deadline</span>
              )}
              <span className="tag">{data.pack.generatedBy === "claude" ? "Written by Claude Sonnet" : "Offline draft"}</span>
            </div>
            {data.match.reasons.length > 0 && (
              <ul className="reasons" style={{ marginTop: 14 }}>
                {data.match.reasons.map((r) => <li key={r}>{r}</li>)}
              </ul>
            )}
          </section>

          {data.aiError && <div className="banner warn">Live drafting failed ({data.aiError}). Showing the offline draft instead.</div>}
          <div className="banner ok"><b>Ready to submit.</b>&nbsp; Review the statement, attach the documents, then submit on the official site yourself.</div>

          <div className="split">
            <section className="panel">
              <div className="section-head" style={{ marginTop: 0 }}>
                <h2>Your statement</h2>
                <button
                  className="btn ghost"
                  onClick={async () => {
                    await navigator.clipboard.writeText(data.pack.statement);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? "✓ Copied" : "Copy text"}
                </button>
              </div>
              <div className="small muted" style={{ marginBottom: 10 }}>Prompt: {data.pack.opportunity.title} application</div>
              <div className="statement">{data.pack.statement}</div>
              <div className="actions" style={{ marginTop: 20 }}>
                <a className="btn primary" href={`/api/draft/${id}?format=pdf`}>Download PDF</a>
                <a className="btn" href={`/api/draft/${id}?format=docx`}>Download DOCX</a>
                <a className="btn ghost" href={data.pack.opportunity.applyUrl} target="_blank" rel="noreferrer">Open official site ↗</a>
              </div>
            </section>

            <aside>
              <section className="panel">
                <h2 style={{ fontFamily: "var(--serif)", fontWeight: 500, fontSize: 22, marginBottom: 10 }}>Documents</h2>
                <ul className="doc-list">
                  {data.pack.documents.map((d) => (
                    <li key={d.name}>
                      <span style={{ color: "var(--ink)" }}>{d.name}</span>
                      <span className={d.status === "ready" ? "tag type" : "tag warn"}>{d.status}</span>
                    </li>
                  ))}
                </ul>
              </section>
              <section className="panel">
                <h2 style={{ fontFamily: "var(--serif)", fontWeight: 500, fontSize: 22, marginBottom: 10 }}>Before you submit</h2>
                <ul className="reasons">
                  {data.pack.checklist.map((c) => <li key={c}>{c}</li>)}
                </ul>
              </section>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
