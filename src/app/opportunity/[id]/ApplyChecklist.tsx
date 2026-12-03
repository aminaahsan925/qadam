"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";

interface Profile { name: string; level: string; field: string; cgpa: number; gradYear: number; city: string; country: string; skills: string[]; achievements: string; goals: string }
interface Record { status: "prepared" | "submitted" | "snoozed"; submittedAt?: string }

const LEVEL: { [k: string]: string } = { bachelor: "Bachelor's", master: "Master's", phd: "PhD" };

/** Which review covers which required document. */
function docKind(name: string): string | null {
  if (/\bcv\b|résumé|resume|curriculum/i.test(name)) return "cv";
  if (/motivation/i.test(name)) return "motivation";
  if (/cover/i.test(name)) return "cover";
  if (/statement|essay|purpose|personal/i.test(name)) return "statement";
  return null;
}

export default function ApplyChecklist({ oppId, title, applyUrl, statement, documents }: { oppId: string; title: string; applyUrl: string; statement: string; documents: string[] }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [email, setEmail] = useState("");
  const [record, setRecord] = useState<Record | null>(null);
  const [reviewed, setReviewed] = useState<string[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void fetch("/api/profile").then((r) => r.json()).then((j) => { setProfile(j.profile); setEmail(j.email ?? ""); }).catch(() => {});
    void fetch("/api/autoapply").then((r) => r.json()).then((q) => setRecord(q.records?.find((r: { id: string }) => r.id === oppId) ?? null)).catch(() => {});
    const load = () => {
      try {
        setReviewed(JSON.parse(localStorage.getItem(`qadam-reviewed-${oppId}`) ?? "[]"));
      } catch {}
    };
    load();
    window.addEventListener("qadam-reviewed", load);
    return () => window.removeEventListener("qadam-reviewed", load);
  }, [oppId]);

  const fields = useMemo(() => {
    if (!profile) return [];
    return [
      ["Full name", profile.name],
      ["Email", email],
      ["Degree level", LEVEL[profile.level] ?? profile.level],
      ["Field of study", profile.field],
      ["CGPA", `${profile.cgpa.toFixed(2)} / 4.00`],
      ["Graduation year", String(profile.gradYear)],
      ["City", profile.city],
      ["Country", profile.country],
      ["Skills", profile.skills.join(", ")],
      ["Key achievement", profile.achievements],
      ["Goals", profile.goals],
      ["Statement / essay", statement],
    ].filter(([, v]) => v && String(v).trim()) as [string, string][];
  }, [profile, email, statement]);

  const docs = documents.map((d) => ({ name: d, kind: docKind(d) }));
  const reviewable = docs.filter((d) => d.kind);
  const doneReviews = reviewable.filter((d) => reviewed.includes(d.kind!)).length;
  const submitted = record?.status === "submitted";

  function copy(label: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1400);
  }

  async function mark(status: "submitted" | "prepared") {
    setSaving(true);
    const res = await fetch("/api/autoapply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "mark", id: oppId, status }) });
    const j = await res.json().catch(() => ({}));
    if (res.ok) setRecord(j.record);
    setSaving(false);
  }

  return (
    <section className={`panel apply${submitted ? " submitted" : ""}`} id="apply">
      <div className="apply-head">
        <div>
          <div className="kicker">Apply with Qadam</div>
          <h2 className="review-title">{submitted ? "Submitted — well done." : "Everything ready. You make the final click."}</h2>
          <p className="small muted">
            {submitted
              ? `Marked as submitted${record?.submittedAt ? ` on ${new Date(record.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}. Reminders for this one have stopped.`
              : "Official portals need your own account and signature, so you submit — Qadam prepares every answer below."}
          </p>
        </div>
        {submitted ? (
          <motion.span className="apply-badge" initial={{ scale: 0.6 }} animate={{ scale: 1 }}>✓</motion.span>
        ) : null}
      </div>

      <ol className="apply-steps">
        <li className={reviewable.length === 0 || doneReviews === reviewable.length ? "done" : ""}>
          <b>Review your documents</b>
          <span>
            {reviewable.length === 0 ? "Nothing to review for this one." : `${doneReviews}/${reviewable.length} reviewed: `}
            {reviewable.map((d) => <span key={d.name} className={`tag${reviewed.includes(d.kind!) ? " type" : ""}`}>{reviewed.includes(d.kind!) ? "✓ " : ""}{d.name}</span>)}
            {doneReviews < reviewable.length && <a href="#review" className="apply-link">Review now ↓</a>}
          </span>
        </li>
        <li className="done"><b>Statement drafted</b><span>Copy it below, or download the PDF/DOCX above.</span></li>
        <li><b>Practise the interview</b><span><Link className="apply-link" href={`/rehearse/${oppId}`}>Open the rehearser →</Link></span></li>
        <li className={submitted ? "done" : ""}><b>Submit on the official site</b><span>Open it, paste the answers below, attach your documents.</span></li>
      </ol>

      {fields.length > 0 && (
        <div className="apply-fields">
          {fields.map(([label, value]) => (
            <div key={label} className={`apply-field${label === "Statement / essay" ? " wide" : ""}`}>
              <div className="apply-field-label">{label}</div>
              <div className="apply-field-value" dir="auto">{label === "Statement / essay" ? `${value.slice(0, 220)}…` : value}</div>
              <button className="btn sm ghost" onClick={() => copy(label, value)}>{copied === label ? "Copied ✓" : "Copy"}</button>
            </div>
          ))}
        </div>
      )}

      <div className="apply-actions">
        {applyUrl && <a className="btn primary" href={applyUrl} target="_blank" rel="noreferrer">Open the official application ↗</a>}
        {submitted ? (
          <button className="btn ghost" onClick={() => mark("prepared")} disabled={saving}>Undo — not submitted yet</button>
        ) : (
          <button className="btn" onClick={() => mark("submitted")} disabled={saving}>{saving ? "Saving…" : `✓ I submitted ${title.length > 30 ? "it" : title}`}</button>
        )}
        {record ? (
          <Link className="btn ghost" href="/applications">In My applications →</Link>
        ) : (
          <button className="btn ghost" onClick={() => mark("prepared")} disabled={saving}>＋ Add to my applications</button>
        )}
      </div>
    </section>
  );
}
