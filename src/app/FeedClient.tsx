"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

type Match = {
  id: string;
  title: string;
  org: string;
  type: string;
  amount: string;
  summary: string;
  score: number;
  daysLeft: number | null;
  reasons: string[];
  matchedSkills: string[];
  deadline: string | null;
  country: string;
  isLive: boolean;
};

type Stats = {
  matches: number;
  prepared: number;
  best: number;
  closingSoon: number;
  totalScanned: number;
  discoveredCount: number;
};

type Run = { at: string; found: number; errors: number };

function timeAgo(iso?: string) {
  if (!iso) return "never";
  const d = Date.now() - Date.parse(iso);
  if (d < 60_000) return "just now";
  const m = Math.floor(d / 60_000);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export default function FeedClient({
  firstName,
  stats,
  matches,
  ineligible,
  runs,
  queueThreshold,
  queueCount,
}: {
  firstName: string;
  stats: Stats;
  matches: Match[];
  ineligible: { id: string; title: string; blockers: string[] }[];
  runs: Run[];
  queueThreshold: number;
  queueCount: number;
}) {
  const router = useRouter();
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [timeFilter, setTimeFilter] = useState<"all" | "7" | "14" | "30">("all");
  const [onlyLive, setOnlyLive] = useState(false);
  const [preview, setPreview] = useState<Match | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const typeCounts = useMemo(() => {
    const c: Record<string, number> = { all: matches.length };
    for (const m of matches) c[m.type] = (c[m.type] ?? 0) + 1;
    return c;
  }, [matches]);

  const filtered = useMemo(() => {
    return matches.filter((m) => {
      if (typeFilter !== "all" && m.type !== typeFilter) return false;
      if (onlyLive && !m.isLive) return false;
      if (timeFilter !== "all") {
        const cap = Number(timeFilter);
        if (m.daysLeft === null) return false;
        if (m.daysLeft > cap) return false;
      }
      return true;
    });
  }, [matches, typeFilter, timeFilter, onlyLive]);

  async function pullNew() {
    setPending("pull");
    try {
      const r = await fetch("/api/discover", { method: "POST" });
      const b = await r.json();
      setToast(b.newItems ? `Found ${b.newItems} new today` : b.errors?.length ? `Network blocked — ${b.errors.length} source(s) unreachable here. On Vercel this will work.` : "No new items this hour. Agent checks again at 06:00 UTC.");
      router.refresh();
    } catch (e) {
      setToast(String(e));
    }
    setPending(null);
    setTimeout(() => setToast(null), 4500);
  }
  async function prepareAll() {
    setPending("prepare");
    try {
      const r = await fetch("/api/autoapply", { method: "POST" });
      const b = await r.json();
      setToast(b.prepared ? `Prepared ${b.prepared} new application${b.prepared === 1 ? "" : "s"}.` : `All matches are already on the queue.`);
      router.refresh();
    } catch (e) {
      setToast(String(e));
    }
    setPending(null);
    setTimeout(() => setToast(null), 4500);
  }

  const types = ["all", "scholarship", "fellowship", "internship", "grant"].filter((t) => typeCounts[t] || t === "all");

  return (
    <main className="wrap">
      <div className="two-col">
        <div>
          <section className="lead">
            <div className="kicker">Daily edition · Agent brief</div>
            <h1>
              Hi {firstName}, <em>{stats.matches}</em> opportunities match you today.
            </h1>
            <p>
              The agent swept {stats.totalScanned} sources overnight, scored each against your profile,
              and {stats.prepared > 0 ? `prepared ${stats.prepared} ready-to-submit pack${stats.prepared === 1 ? "" : "s"}` : "is waiting for you to kick off the first batch"}. Review, then submit on the official site.
            </p>
          </section>

          <section className="stat-strip">
            <div className="stat-cell">
              <div className="label">Matches</div>
              <div className="value num">{stats.matches}</div>
              <div className="delta up">of {stats.totalScanned} scanned</div>
            </div>
            <div className="stat-cell">
              <div className="label">Best fit</div>
              <div className="value num">{stats.best}</div>
              <div className="delta">out of 100</div>
            </div>
            <div className="stat-cell">
              <div className="label">Packs prepared</div>
              <div className="value num">{stats.prepared}</div>
              <div className="delta">threshold {queueThreshold}+</div>
            </div>
            <div className="stat-cell">
              <div className="label">Closing in 30d</div>
              <div className="value num">{stats.closingSoon}</div>
              <div className="delta">act on these first</div>
            </div>
          </section>

          <div className="filter-bar">
            <span className="label">Type</span>
            {types.map((t) => (
              <button
                key={t}
                className={`chip ${typeFilter === t ? "active" : ""}`}
                onClick={() => setTypeFilter(t)}
              >
                {t === "all" ? "All" : t[0].toUpperCase() + t.slice(1)}
                <span className="count">{typeCounts[t] ?? 0}</span>
              </button>
            ))}
            <span className="label" style={{ marginLeft: 10 }}>Closing in</span>
            {([["all", "any"], ["30", "30 days"], ["14", "14 days"], ["7", "7 days"]] as const).map(([v, l]) => (
              <button key={v} className={`chip ${timeFilter === v ? "active" : ""}`} onClick={() => setTimeFilter(v)}>{l}</button>
            ))}
            <button className={`chip ${onlyLive ? "active" : ""}`} onClick={() => setOnlyLive((v) => !v)}>Live today</button>
            <div className="right">{filtered.length} showing · press <kbd style={{ padding: "1px 5px", border: "1px solid var(--line)", borderRadius: 4, background: "var(--paper-2)" }}>⌘ K</kbd></div>
          </div>

          <div className="sec">
            <h2>The Feed <span className="mono">· RANKED BY FIT</span></h2>
            <div className="ruled" />
            <div className="right">Updated {timeAgo(runs[0]?.at)}</div>
          </div>

          {filtered.length === 0 ? (
            <div className="empty">
              <h2 style={{ fontFamily: "var(--serif)", fontSize: 22, marginBottom: 8, color: "var(--ink)" }}>Nothing matches these filters</h2>
              <p style={{ color: "var(--muted)" }}>Clear a chip, or press <kbd>⌘ K</kbd> to search.</p>
            </div>
          ) : (
            <div className="feed-list">
              {filtered.map((m, i) => (
                <article key={m.id} className={`row${m.isLive ? " live" : ""}`}>
                  <div className="row-main">
                    <div className="title-line">
                      <h3><Link href={`/opportunity/${m.id}`}>{m.title}</Link></h3>
                      <span className="type-pill">{m.type}</span>
                      {m.isLive && <span className="live-pill">● Live today</span>}
                    </div>
                    <div className="org-line"><span>{m.org}</span> · {m.country} · {m.amount}</div>
                    <p className="summary">{m.summary}</p>
                    <div className="why">
                      {m.reasons.map((r) => <span key={r}>{r}</span>)}
                    </div>
                    <div className="meta">
                      <span>No. <b className="num">{String(i + 1).padStart(2, "0")}</b></span>
                      {m.daysLeft !== null ? (
                        <span>
                          Deadline <b className={m.daysLeft <= 14 ? "danger" : m.daysLeft <= 30 ? "warn" : ""}>{m.daysLeft} days</b>
                        </span>
                      ) : (
                        <span>Deadline <b>Rolling</b></span>
                      )}
                      {m.matchedSkills.length > 0 && <span>Skills <b className="brand num">{m.matchedSkills.length} match{m.matchedSkills.length === 1 ? "" : "es"}</b></span>}
                    </div>
                  </div>
                  <div className="row-side">
                    <div className="score-big num">{m.score}</div>
                    <button className="btn sm" onClick={() => setPreview(m)}>Preview</button>
                    <Link href={`/opportunity/${m.id}`} className="open">Open pack →</Link>
                  </div>
                </article>
              ))}
            </div>
          )}

          {ineligible.length > 0 && (
            <details className="panel" style={{ marginTop: 28 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 14, color: "var(--ink)" }}>
                Filed for later ({ineligible.length}) — details don't fit your profile yet
              </summary>
              <ul className="doc-list" style={{ marginTop: 14 }}>
                {ineligible.map((m) => (
                  <li key={m.id}>
                    <span style={{ color: "var(--ink)" }}>{m.title}</span>
                    <span className="small muted">{m.blockers.join("; ")}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <p className="disclaimer">
            Qadam pulls public RSS feeds (Scholars4Dev, Opportunity Desk, Google News and more) every day at 06:00 UTC,
            matches your profile with a rules-first engine, and auto-prepares every pack above fit {queueThreshold}.
            Scholarship portals don't accept automated submissions, so the agent stops at ready-to-submit by design. Deadlines change each cycle; verify on the official page before submitting.
          </p>
        </div>

        <aside className="aside">
          <div className="panel">
            <h3><span className="dot" /> Agent · Live</h3>
            <div className="q-kpi"><span>Discovered total</span><b className="num">{stats.discoveredCount + stats.totalScanned - stats.discoveredCount}</b></div>
            <div className="q-kpi"><span>Prepared packs</span><b className="num">{queueCount}</b></div>
            <div className="q-kpi"><span>Fit threshold</span><b className="num">{queueThreshold}</b></div>
          </div>
          <div className="panel">
            <h3>Actions</h3>
            <div className="actions">
              <button className="btn" onClick={pullNew} disabled={pending === "pull"}>{pending === "pull" ? "Pulling…" : "Pull new ↓"}<kbd>⌘K</kbd></button>
              <button className="btn primary" onClick={prepareAll} disabled={pending === "prepare" || matches.length === 0}>
                {pending === "prepare" ? "Preparing…" : `Auto-apply to ${matches.length}`}
              </button>
              <a className="btn" href="/api/autoapply?format=zip">Download all PDFs</a>
            </div>
          </div>
          <div className="panel">
            <h3>Activity</h3>
            {runs.length === 0 ? (
              <p className="small muted">No runs yet. Press ⌘K → "Pull new opportunities now".</p>
            ) : (
              <ul className="timeline-mini">
                {runs.map((r) => (
                  <li key={r.at}>
                    <time>{formatTime(r.at)}</time>
                    <span>
                      {r.found > 0 ? `Discovered ${r.found} new opportunit${r.found === 1 ? "y" : "ies"}` : "Sweep completed, no new items"}
                      {r.errors > 0 && <span className="muted"> · {r.errors} source(s) unreachable</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {preview && (
        <>
          <div className="sheet-scrim" onClick={() => setPreview(null)} />
          <aside className="sheet" role="dialog" aria-label={`${preview.title} preview`}>
            <header className="sheet-head">
              <div>
                <div className="org">{preview.org} · {preview.country}</div>
                <h2>{preview.title}</h2>
                <div style={{ marginTop: 10 }}>
                  <span className="tag type">{preview.type}</span>{" "}
                  {preview.daysLeft !== null && <span className={`tag ${preview.daysLeft <= 14 ? "danger" : "warn"}`}>{preview.daysLeft} days left</span>}
                  {preview.isLive && <span className="tag warn" style={{ marginLeft: 6 }}>● Live today</span>}
                </div>
              </div>
              <button className="sheet-close" onClick={() => setPreview(null)} aria-label="Close">✕</button>
            </header>
            <div className="sheet-body">
              <section>
                <h3>Fit</h3>
                <div className="big-score num">{preview.score}<sup>/100</sup></div>
              </section>
              <section>
                <h3>Why this fits</h3>
                <ul className="reasons">{preview.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              </section>
              <section>
                <h3>Summary</h3>
                <p>{preview.summary}</p>
              </section>
              <section>
                <h3>Amount</h3>
                <p>{preview.amount}</p>
              </section>
              {preview.deadline && (
                <section>
                  <h3>Deadline</h3>
                  <p className="deadline">{preview.deadline} · <span className="muted">{preview.daysLeft} days remaining</span></p>
                </section>
              )}
            </div>
            <footer className="sheet-foot">
              <Link className="btn primary" href={`/opportunity/${preview.id}`}>Open pack →</Link>
              <button className="btn" onClick={() => setPreview(null)}>Close</button>
            </footer>
          </aside>
        </>
      )}

      {toast && <div className="toast">{toast}</div>}
    </main>
  );
}
