"use client";
import { useState } from "react";
import type { SharedRecord } from "@/lib/community";

type Decision = "approve" | "reject" | "hide" | "delete";
const ORDER = { pending: 0, hidden: 1, approved: 2, rejected: 3 } as const;

export default function Moderation({ initial }: { initial: SharedRecord[] }) {
  const [items, setItems] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function decide(id: string, decision: Decision) {
    setBusy(id);
    setError(null);
    const res = await fetch("/api/admin/community", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, decision }) });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) return setError(j.error ?? "That didn't work.");
    setItems((xs) => (decision === "delete" ? xs.filter((x) => x.opportunity.id !== id) : xs.map((x) => (x.opportunity.id === id ? j.record : x))));
  }

  const sorted = [...items].sort((a, b) => ORDER[a.status ?? "pending"] - ORDER[b.status ?? "pending"]);
  if (!sorted.length) return <p>No shared posts yet.</p>;
  return (
    <>
      {error && <div className="banner danger" role="alert">{error}</div>}
      <ul className="admin-list">
        {sorted.map((r) => {
          const o = r.opportunity;
          return (
            <li key={o.id} className={`admin-item ${r.status ?? "pending"}`}>
              <div className="admin-head">
                <b>{o.title}</b> <span className="muted">· {o.org}</span>
                <span className="tag">{r.status ?? "pending"}</span>
                {!!r.reports && <span className="tag danger">{r.reports} report{r.reports === 1 ? "" : "s"}</span>}
                <span className="tag">{r.shares} share{r.shares === 1 ? "" : "s"}</span>
              </div>
              <p>{o.summary}</p>
              <p className="muted">
                Deadline {o.deadline ?? "not stated"} · {o.amount} · who: {o.countries.length ? o.countries.join(", ") : o.openToAll ? "all nationalities" : "not stated"}
                {o.risk && o.risk.level !== "low" && <> · <b>risk {o.risk.level}</b>: {o.risk.flags.join("; ")}</>}
              </p>
              {o.applyUrl && <p><a href={o.applyUrl} target="_blank" rel="noreferrer noopener">{o.applyUrl}</a></p>}
              <div className="admin-actions">
                {r.status !== "approved" && <button className="btn sm primary" disabled={busy === o.id} onClick={() => decide(o.id, "approve")}>Approve</button>}
                {r.status === "approved" && <button className="btn sm" disabled={busy === o.id} onClick={() => decide(o.id, "hide")}>Hide</button>}
                {r.status !== "rejected" && <button className="btn sm" disabled={busy === o.id} onClick={() => decide(o.id, "reject")}>Reject</button>}
                <button className="btn sm ghost" disabled={busy === o.id} onClick={() => decide(o.id, "delete")}>Delete</button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
