"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { friendlyError } from "@/lib/friendly";

type Status = "prepared" | "submitted" | "snoozed";
type Rec = { id: string; title: string; org: string; score: number; deadline: string | null; applyUrl: string; preparedAt: string; status: Status; submittedAt?: string };

const LABEL: Record<Status, string> = { prepared: "Ready to submit", submitted: "Submitted", snoozed: "Snoozed" };

function daysLeft(deadline: string | null): number | null {
  if (!deadline) return null;
  return Math.ceil((Date.parse(`${deadline}T23:59:59Z`) - Date.now()) / 86_400_000);
}

/**
 * The student's application tracker. Qadam prepares each pack; scholarship portals don't accept
 * automated submissions, so the student submits on the official site and ticks it off here.
 */
export default function ApplicationsView({ initial, threshold }: { initial: Rec[]; threshold: number }) {
  const router = useRouter();
  const [recs, setRecs] = useState(initial);
  const [tab, setTab] = useState<Status>("prepared");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const counts = useMemo(() => ({ prepared: 0, submitted: 0, snoozed: 0, ...Object.fromEntries((["prepared", "submitted", "snoozed"] as Status[]).map((s) => [s, recs.filter((r) => r.status === s).length])) }), [recs]);
  const shown = recs
    .filter((r) => r.status === tab)
    .sort((a, b) => (daysLeft(a.deadline) ?? 9999) - (daysLeft(b.deadline) ?? 9999));

  async function mark(id: string, status: Status) {
    setBusy(id);
    try {
      const res = await fetch("/api/autoapply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "mark", id, status }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      setRecs((cur) => cur.map((r) => (r.id === id ? { ...r, status, submittedAt: status === "submitted" ? new Date().toISOString() : undefined } : r)));
      setNote(status === "submitted" ? "Marked as submitted. Good luck! 🎉" : status === "snoozed" ? "Snoozed. It's under “Snoozed” if you change your mind." : "Moved back to ready to submit.");
    } catch (e) {
      setNote(friendlyError(e));
    }
    setBusy(null);
  }

  async function addMatches() {
    setBusy("add");
    try {
      const res = await fetch("/api/autoapply", { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setNote(j.prepared ? `Added ${j.prepared} new application${j.prepared === 1 ? "" : "s"}.` : `No new matches with fit ${threshold}+ since last time. Everything that qualifies is already here.`);
      router.refresh();
      const q = await (await fetch("/api/autoapply")).json();
      if (Array.isArray(q.records)) setRecs(q.records);
    } catch (e) {
      setNote(friendlyError(e));
    }
    setBusy(null);
  }

  return (
    <main className="wrap apps">
      <section className="lead">
        <div className="kicker">My applications</div>
        <h1>{counts.prepared} ready to submit · <em>{counts.submitted}</em> submitted</h1>
        <p>
          Qadam prepares each application pack (statement, checklist, documents). Scholarship portals don&apos;t accept
          automatic submissions, so you submit on the official site, then tick it off here. Qadam reminds you before deadlines.
        </p>
      </section>

      <div className="apps-bar">
        <div className="apps-tabs" role="tablist">
          {(["prepared", "submitted", "snoozed"] as Status[]).map((s) => (
            <button key={s} role="tab" aria-selected={tab === s} className={`chip${tab === s ? " active" : ""}`} onClick={() => setTab(s)}>
              {LABEL[s]} <span className="count">{counts[s]}</span>
            </button>
          ))}
        </div>
        <button className="btn sm" onClick={addMatches} disabled={busy === "add"}>{busy === "add" ? "Checking your matches…" : `＋ Add my fit ${threshold}+ matches`}</button>
      </div>
      {note && <div className="banner apps-note" role="status">{note}</div>}

      {shown.length === 0 ? (
        <div className="empty">
          <h2>{tab === "prepared" ? "Nothing waiting" : tab === "submitted" ? "Nothing submitted yet" : "Nothing snoozed"}</h2>
          <p className="muted">{tab === "prepared" ? <>Open any match on your <Link href="/feed">feed</Link> and press “Add to my applications”, or add all your strong matches above.</> : "Applications move here when you change their status."}</p>
        </div>
      ) : (
        <ul className="apps-list">
          {shown.map((r) => {
            const d = daysLeft(r.deadline);
            return (
              <li key={r.id} className={`apps-row ${r.status}`}>
                <div className="apps-main">
                  <Link href={`/opportunity/${r.id}`} className="apps-title">{r.title}</Link>
                  <div className="apps-meta">
                    <span>{r.org}</span>
                    {r.score > 0 && <span>fit {r.score}</span>}
                    {r.status === "submitted" && r.submittedAt ? (
                      <span className="ok">✓ submitted {new Date(r.submittedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                    ) : d === null ? <span>Rolling deadline</span> : (
                      <span className={d <= 7 ? "danger" : d <= 30 ? "warn" : ""}>{d < 0 ? "Deadline passed" : d === 0 ? "Due today" : `${d} days left`}</span>
                    )}
                  </div>
                </div>
                <div className="apps-actions">
                  <Link className="btn sm" href={`/opportunity/${r.id}`}>Open pack</Link>
                  {r.status === "prepared" && r.applyUrl && <a className="btn sm" href={r.applyUrl} target="_blank" rel="noreferrer">Official site ↗</a>}
                  {r.status !== "submitted" && <button className="btn sm primary" disabled={busy === r.id} onClick={() => mark(r.id, "submitted")}>✓ I submitted</button>}
                  {r.status === "prepared" && <button className="btn sm ghost" disabled={busy === r.id} onClick={() => mark(r.id, "snoozed")}>Snooze</button>}
                  {r.status !== "prepared" && <button className="btn sm ghost" disabled={busy === r.id} onClick={() => mark(r.id, "prepared")}>Undo</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
