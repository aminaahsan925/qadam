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
    return () => {
      cancelled = true;
    };
  }, [id]);

  const stepIndex = ["discover", "match", "draft", "ready"].indexOf(step);
  const steps: { key: Step; label: string; desc: string }[] = [
    { key: "discover", label: "Discover", desc: "Opportunity found" },
    { key: "match", label: "Match", desc: "Eligibility checked" },
    { key: "draft", label: "Draft", desc: "Statement written" },
    { key: "ready", label: "Ready", desc: "Review and submit" },
  ];

  return (
    <main className="wrap">
      <p className="small"><Link href="/">← Back to feed</Link></p>
      <ol className="timeline" aria-label="Agent progress">
        {steps.map((s, i) => (
          <li key={s.key} className={i <= stepIndex ? "done" : ""}>
            <b>{s.label}</b>{s.desc}
          </li>
        ))}
      </ol>

      {error && <div className="banner danger">{error}</div>}
      {!data && !error && <div className="panel empty">Agent is working on your application…</div>}

      {data && (
        <>
          <section className="panel" style={{ marginBottom: 16 }}>
            <div className="small muted">{data.pack.opportunity.org}</div>
            <h1 style={{ marginTop: 4 }}>{data.pack.opportunity.title}</h1>
            <div className="tags" style={{ marginTop: 10 }}>
              <span className="tag type">Fit {data.match.score}/100</span>
              {data.match.daysLeft !== null ? (
                <span className={data.match.daysLeft <= 14 ? "tag danger" : "tag warn"}>{data.match.daysLeft} days left</span>
              ) : (
                <span className="tag">Rolling deadline</span>
              )}
              <span className="tag">{data.pack.generatedBy === "claude" ? "Written by Claude" : "Offline draft"}</span>
            </div>
            {data.match.reasons.length > 0 && (
              <ul className="reasons" style={{ marginTop: 12 }}>
                {data.match.reasons.map((r) => <li key={r}>{r}</li>)}
              </ul>
            )}
          </section>

          {data.aiError && <div className="banner warn">Live drafting failed ({data.aiError}). Showing the offline draft instead.</div>}
          <div className="banner ok"><b>Ready to submit.</b> Review the statement, attach the documents, then submit on the official site yourself.</div>

          <div className="split">
            <section className="panel">
              <div className="actions" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Your statement</h2>
                <button
                  className="btn"
                  onClick={async () => {
                    await navigator.clipboard.writeText(data.pack.statement);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? "Copied" : "Copy text"}
                </button>
              </div>
              <div className="small muted" style={{ marginBottom: 8 }}>Prompt: {data.pack.opportunity.title} application</div>
              <div className="statement">{data.pack.statement}</div>
              <div className="actions" style={{ marginTop: 16 }}>
                <a className="btn primary" href={`/api/draft/${id}?format=pdf`}>Download PDF</a>
                <a className="btn" href={`/api/draft/${id}?format=docx`}>Download DOCX</a>
                <a className="btn" href={data.pack.opportunity.applyUrl} target="_blank" rel="noreferrer">Open official site ↗</a>
              </div>
            </section>

            <aside className="panel">
              <h2>Documents</h2>
              <ul className="doc-list">
                {data.pack.documents.map((d) => (
                  <li key={d.name}>
                    <span>{d.name}</span>
                    <span className={d.status === "ready" ? "tag" : "tag warn"}>{d.status}</span>
                  </li>
                ))}
              </ul>
              <h2 style={{ marginTop: 20 }}>Before you submit</h2>
              <ul className="reasons">
                {data.pack.checklist.map((c) => <li key={c}>{c}</li>)}
              </ul>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
