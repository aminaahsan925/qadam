"use client";

import Progress from "@/app/Progress";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";
import { isRtl } from "@/lib/language";
import { fileToPart, speak, stopSpeaking } from "../../voice";

type DocType = "cv" | "statement" | "motivation" | "cover";
interface Edit { quote: string; suggestion: string; why: string; severity: "high" | "medium" | "low" }
interface Review {
  docType: string; score: number; summary: string; strengths: string[]; edits: Edit[]; missing: string[];
  wordCount: number | null; wordLimit: number | null; improved: string; language: "en" | "ur" | "roman" | "pa"; via: "gemini" | "rules";
}

const TYPES: { id: DocType; label: string }[] = [
  { id: "cv", label: "CV" },
  { id: "statement", label: "Statement of purpose" },
  { id: "motivation", label: "Motivation letter" },
  { id: "cover", label: "Cover letter" },
];
const ease = [0.22, 1, 0.36, 1] as const;

export function markReviewed(oppId: string, docType: string) {
  try {
    const key = `qadam-reviewed-${oppId}`;
    const cur = new Set<string>(JSON.parse(localStorage.getItem(key) ?? "[]"));
    cur.add(docType);
    localStorage.setItem(key, JSON.stringify([...cur]));
    window.dispatchEvent(new Event("qadam-reviewed"));
  } catch {}
}

export default function DocReview({ oppId }: { oppId: string }) {
  const [docType, setDocType] = useState<DocType>("cv");
  const [file, setFile] = useState<{ mimeType: string; data: string; name: string } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [showImproved, setShowImproved] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function pick(f: File | undefined) {
    if (!f) return;
    if (f.size > 8_000_000) return setError("That file is too big — try a PDF under 3 MB.");
    setError(null);
    const part = await fileToPart(f);
    if (part.data.length > 4_000_000) return setError("That file is too big — try a PDF under 3 MB.");
    setFile({ ...part, name: f.name });
  }

  async function run() {
    if (!file && !text.trim()) return setError("Upload your document or paste its text.");
    setBusy(true);
    setError(null);
    setReview(null);
    stopSpeaking();
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ docType, oppId, text: text.trim() || undefined, file: file ? { mimeType: file.mimeType, data: file.data } : undefined }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't review that document.");
      setReview(j);
      setShowImproved(false);
      markReviewed(oppId, docType);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function copy(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <section className="panel review" id="review">
      <div className="kicker">Document review</div>
      <h2 className="review-title">Upload your document — Qadam tells you exactly what to change.</h2>
      <p className="small muted">Reviewed for this opportunity specifically. Explanations in your language; the document stays in English.</p>

      <div className="review-types">
        {TYPES.map((t) => (
          <button key={t.id} className={`chip${docType === t.id ? " active" : ""}`} onClick={() => setDocType(t.id)}>{t.label}</button>
        ))}
      </div>

      <div className="review-input">
        <button type="button" className={`review-file${file ? " has" : ""}`} onClick={() => fileRef.current?.click()}>
          {file ? <>📄 {file.name} <span className="muted">· change</span></> : <>Upload PDF or photo</>}
        </button>
        <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        <textarea dir="auto" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="…or paste the text here" />
        <button className="btn primary" onClick={run} disabled={busy || (!file && !text.trim())}>{busy ? <Progress steps={["Reading your document…", "Checking it against this opportunity…", "Writing specific fixes…"]} every={4500} /> : "Review with Qadam →"}</button>
      </div>
      {error && <div className="banner danger" style={{ marginTop: 12 }}>{error}</div>}

      <AnimatePresence>
        {review && (
          <motion.div className="review-result" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
            <div className="review-head">
              <div className={`review-score ${review.score >= 75 ? "good" : review.score >= 50 ? "ok" : "low"}`}>
                <span className="num">{review.score}</span><small>/100</small>
              </div>
              <div className="review-summary">
                <p dir="auto" className={isRtl(review.summary) ? "ur-text" : ""}>{review.summary}</p>
                <div className="review-meta">
                  {review.wordCount !== null && <span>{review.wordCount} words{review.wordLimit ? ` · limit ${review.wordLimit}` : ""}</span>}
                  {review.via === "rules" && <span>Automatic check — AI review offline</span>}
                  <button className="btn sm" onClick={() => (speaking ? stopSpeaking() : speak(review.summary, review.language, setSpeaking))}>{speaking ? "■ Stop" : "▶ Listen"}</button>
                </div>
              </div>
            </div>

            {review.strengths.length > 0 && (
              <div className="review-block">
                <h4>What's working</h4>
                <ul>{review.strengths.map((s) => <li key={s} dir="auto" className={isRtl(s) ? "ur-text" : ""}>{s}</li>)}</ul>
              </div>
            )}

            {review.edits.length > 0 && (
              <div className="review-block">
                <h4>Change these ({review.edits.length})</h4>
                {review.edits.map((e, i) => (
                  <motion.div key={i} className={`review-edit ${e.severity}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
                    <div className="review-quote">“{e.quote}”</div>
                    <div className="review-arrow">→</div>
                    <div className="review-suggestion">{e.suggestion}</div>
                    <div className="review-why-row">
                      <span dir="auto" className={`review-why${isRtl(e.why) ? " ur-text" : ""}`}>{e.why}</span>
                      <button className="btn sm ghost" onClick={() => copy(`e${i}`, e.suggestion)}>{copied === `e${i}` ? "Copied ✓" : "Copy"}</button>
                    </div>
                  </motion.div>
                ))}
              </div>
            )}

            {review.missing.length > 0 && (
              <div className="review-block">
                <h4>Missing for this opportunity</h4>
                <ul>{review.missing.map((m) => <li key={m} dir="auto" className={isRtl(m) ? "ur-text" : ""}>{m}</li>)}</ul>
              </div>
            )}

            {review.improved && (
              <div className="review-block">
                <button className="btn" onClick={() => setShowImproved((v) => !v)}>{showImproved ? "Hide" : "Show"} improved version</button>
                {showImproved && (
                  <div className="review-improved">
                    <pre>{review.improved}</pre>
                    <button className="btn sm" onClick={() => copy("improved", review.improved)}>{copied === "improved" ? "Copied ✓" : "Copy improved version"}</button>
                    <p className="small muted">Replace every [placeholder] with your real details before using it.</p>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
