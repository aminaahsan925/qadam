"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { deadlineIcs, whatsappShareUrl } from "@/lib/ics";

interface Profile { name: string; level: string; field: string; cgpa: number; gradYear: number; city: string; country: string; skills: string[]; achievements: string; goals: string; birthYear?: number; domicile?: string; englishTest?: { kind: string; score?: number } }
type Status = "prepared" | "snoozed" | "submitted" | "interview" | "accepted" | "rejected";
interface Record { status: Status; submittedAt?: string; updatedAt?: string }

const AFTER: { status: Status; label: string }[] = [
  { status: "submitted", label: "Waiting to hear" },
  { status: "interview", label: "Interview" },
  { status: "accepted", label: "Accepted" },
  { status: "rejected", label: "Not this time" },
];
const HEADLINE: Partial<{ [K in Status]: string }> = {
  submitted: "Submitted. Well done.",
  interview: "Interview stage. Practise out loud.",
  accepted: "Accepted. Congratulations!",
  rejected: "Not this time. Your work carries to the next one.",
};

/** Papers Pakistani applications usually ask for. Qadam never stores the numbers on them. */
const PK_PAPERS = [
  "CNIC (or B-Form if under 18): number and a clear scan of both sides",
  "Domicile certificate",
  "Matric and Intermediate certificates, with IBCC equivalence if you studied O/A Levels",
  "Degree and transcripts, HEC-attested if the programme asks",
  "Passport valid for 6+ months beyond the programme start, for study abroad",
  "Income certificate or salary slips, for need-based awards",
];

const LEVEL: { [k: string]: string } = { bachelor: "Bachelor's", master: "Master's", phd: "PhD" };

/** Which review covers which required document. */
function docKind(name: string): string | null {
  if (/\bcv\b|résumé|resume|curriculum/i.test(name)) return "cv";
  if (/motivation/i.test(name)) return "motivation";
  if (/cover/i.test(name)) return "cover";
  if (/statement|essay|purpose|personal/i.test(name)) return "statement";
  return null;
}

export default function ApplyChecklist({ oppId, title, org, deadline, applyUrl, documents }: { oppId: string; title: string; org: string; deadline: string | null; applyUrl: string; documents: string[] }) {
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
      ["Birth year", profile.birthYear ? String(profile.birthYear) : ""],
      ["Domicile", profile.domicile ?? ""],
      ["English", profile.englishTest ? `${profile.englishTest.kind === "moi" ? "English-medium degree (MOI letter)" : profile.englishTest.kind.toUpperCase()}${profile.englishTest.score ? ` ${profile.englishTest.score}` : ""}` : ""],
    ].filter(([, v]) => v && String(v).trim()) as [string, string][];
  }, [profile, email]);

  const docs = documents.map((d) => ({ name: d, kind: docKind(d) }));
  const reviewable = docs.filter((d) => d.kind);
  const doneReviews = reviewable.filter((d) => reviewed.includes(d.kind!)).length;
  const status: Status = record?.status ?? "prepared";
  const submitted = status === "submitted" || status === "interview" || status === "accepted" || status === "rejected";

  function downloadIcs() {
    if (!deadline) return;
    const blob = new Blob([deadlineIcs({ id: oppId, title, org, deadline, url: applyUrl })], { type: "text/calendar" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${oppId}-deadline.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const share = whatsappShareUrl(`${title} (${org})${deadline ? `, closes ${new Date(`${deadline}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : ""}. Official page: ${applyUrl}`);

  function copy(label: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1400);
  }

  async function mark(status: Status) {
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
          <h2 className="review-title">{HEADLINE[status] ?? "Your checklist. You make the final click."}</h2>
          <p className="small muted">
            {submitted
              ? `Marked as submitted${record?.submittedAt ? ` on ${new Date(record.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""}. Reminders for this one have stopped.`
              : "Official portals need your own account and signature, so you write and submit it yourself. Qadam keeps the checklist."}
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
        <li><b>Write your statement</b><span>Follow the plan above, in your own words, then run it through the review.</span></li>
        <li><b>Gather your papers</b><span><details className="pk-papers"><summary>What Pakistani applications usually ask for</summary><ul>{PK_PAPERS.map((p) => <li key={p}>{p}</li>)}</ul></details></span></li>
        <li><b>Practise the interview</b><span><Link className="apply-link" href={`/rehearse/${oppId}`}>Open the rehearser →</Link></span></li>
        <li className={submitted ? "done" : ""}><b>Submit on the official site</b><span>Open it, copy your details from below, attach your documents.</span></li>
      </ol>

      {fields.length > 0 && (
        <div className="apply-fields">
          {fields.map(([label, value]) => (
            <div key={label} className="apply-field">
              <div className="apply-field-label">{label}</div>
              <div className="apply-field-value" dir="auto">{value}</div>
              <button className="btn sm ghost" onClick={() => copy(label, value)}>{copied === label ? "Copied ✓" : "Copy"}</button>
            </div>
          ))}
        </div>
      )}

      <div className="apply-actions">
        {applyUrl && <a className="btn primary" href={applyUrl} target="_blank" rel="noreferrer">Open the official application ↗</a>}
        {deadline && <button className="btn" onClick={downloadIcs}>📅 Add deadline to calendar</button>}
        <a className="btn" href={share} target="_blank" rel="noreferrer">Share on WhatsApp</a>
        {!submitted && <button className="btn" onClick={() => mark("submitted")} disabled={saving}>{saving ? "Saving…" : `✓ I submitted ${title.length > 30 ? "it" : title}`}</button>}
        {record ? (
          <Link className="btn ghost" href="/applications">In My applications →</Link>
        ) : (
          <button className="btn ghost" onClick={() => mark("prepared")} disabled={saving}>＋ Add to my applications</button>
        )}
      </div>
      {submitted && (
        <div className="apply-status" role="group" aria-label="Application status">
          <span className="small muted">Where is it now?</span>
          {AFTER.map((a) => (
            <button key={a.status} className={`btn sm${status === a.status ? " primary" : " ghost"}`} aria-pressed={status === a.status} onClick={() => mark(a.status)} disabled={saving}>{a.label}</button>
          ))}
          <button className="btn sm ghost" onClick={() => mark("prepared")} disabled={saving}>Undo: not submitted</button>
        </div>
      )}
    </section>
  );
}
