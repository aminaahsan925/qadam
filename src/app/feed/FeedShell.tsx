"use client";

import { friendlyError } from "@/lib/friendly";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { Session } from "@/lib/auth";
import Palette from "../Palette";
import Chat from "../Chat";
import RefreshMatches from "./RefreshMatches";
import CrewTrace from "../CrewTrace";
import { forgetOfflinePages } from "@/lib/offline";

type Match = {
  id: string; title: string; org: string; type: string; amount: string; summary: string;
  score: number; daysLeft: number | null; reasons: string[]; matchedSkills: string[];
  deadline: string | null; country: string; isLive: boolean; shares?: number; submitted?: boolean; confirmed?: boolean; deadlineNote?: string; lastVerifiedAt?: string;
};
type Stats = { matches: number; prepared: number; best: number; closingSoon: number; totalScanned: number; discoveredCount: number; sources: number };
type Run = { at: string; found: number; errors: number };
type ScamAlerts = { count: number; latest?: { title: string; verdict: string } };
const PAGE = 20;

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

function formatWhen(iso: string) {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? formatTime(iso) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

const easeOut = [0.22, 1, 0.36, 1] as const;

function Topbar({ session }: { session: Session }) {
  const router = useRouter();
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  async function signOut() {
    await forgetOfflinePages();
    await fetch("/api/auth", { method: "POST", body: JSON.stringify({ action: "signout" }), headers: { "content-type": "application/json" } });
    router.push("/");
  }
  const initials = session.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <header className="masthead">
      <div className="masthead-top">
        <div className="masthead-top-l">
          <span>Vol. I · Edition 001</span>
          <span className="muted" suppressHydrationWarning>{today}</span>
        </div>
        <div className="masthead-top-r">
          <span className="live">Agent online</span>
          <span className="muted">Daily sweep at 06:00 UTC</span>
        </div>
      </div>
      <div className="masthead-bar">
        <Link href="/feed" className="brand-title" style={{ color: "var(--ink)" }}>
          <span className="brand-mark"><span className="ur">قدم</span></span>
          <span>
            <span className="brand-name">Qadam</span>
            <div className="brand-tag">Opportunity agent</div>
          </span>
        </Link>
        <Palette />
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <nav className="nav">
            <Link href="/feed">Feed</Link>
            <Link href="/applications">Applications</Link>
            <Link href="/profile">Profile</Link>
          </nav>
          <button className="topbar-user" onClick={signOut} title="Sign out">
            <span className="avatar">{initials}</span>
            <span>{session.name.split(" ")[0]}</span>
          </button>
        </div>
      </div>
    </header>
  );
}

function IntroOverlay({ stats, onDone }: { stats: Stats; onDone: () => void }) {
  const [step, setStep] = useState(0);
  const items = [
    { label: "Discovering", sub: `Sweeping ${stats.sources} feeds · ${stats.totalScanned} listings`, val: stats.totalScanned },
    { label: "Matching", sub: "Scoring against your profile", val: stats.matches },
    { label: "Drafting", sub: `Fit threshold 60+`, val: stats.prepared },
    { label: "Ready", sub: "Review and submit", val: stats.prepared },
  ];
  useEffect(() => {
    if (step < items.length) {
      const t = setTimeout(() => setStep(step + 1), 700);
      return () => clearTimeout(t);
    }
    const t = setTimeout(onDone, 600);
    return () => clearTimeout(t);
  }, [step, items.length, onDone]);

  return (
    <motion.div
      className="intro-scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="intro-card">
        <motion.span
          className="brand-mark"
          initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          transition={{ duration: 0.6, ease: easeOut }}
          style={{ display: "grid", placeItems: "center" }}
        >
          <span className="ur">قدم</span>
        </motion.span>
        <motion.h2
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.1 }}
        >
          The agent is at work.
        </motion.h2>
        <div className="intro-steps">
          {items.map((it, i) => (
            <motion.div
              className={`intro-step${i < step ? " done" : ""}`}
              key={it.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: i <= step ? 1 : 0.4, y: 0 }}
              transition={{ duration: 0.35, delay: 0.1 + i * 0.1 }}
            >
              <span className="idx">{i < step ? "✓" : String(i + 1).padStart(2, "0")}</span>
              <span>
                <span className="label">{it.label}</span>
                <div className="sub">{it.sub}</div>
              </span>
              <motion.span
                className="val"
                initial={{ opacity: 0 }}
                animate={{ opacity: i < step ? 1 : 0 }}
                transition={{ duration: 0.4 }}
              >
                {it.val}
              </motion.span>
            </motion.div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

export default function FeedShell({
  session, firstName, stats, matches, ineligible, runs, queueThreshold, queueCount, onboarded, agentLog = [], scams = { count: 0 },
}: {
  session: Session; firstName: string; stats: Stats; matches: Match[];
  ineligible: { id: string; title: string; blockers: string[] }[]; runs: Run[];
  queueThreshold: number; queueCount: number; onboarded: boolean;
  agentLog?: { at: string; text: string; by: "chat" | "daily"; oppId?: string }[];
  scams?: ScamAlerts;
}) {
  const router = useRouter();
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [timeFilter, setTimeFilter] = useState<"all" | "7" | "14" | "30">("all");
  const [reported, setReported] = useState<Set<string>>(new Set());
  async function report(id: string) {
    const res = await fetch("/api/community/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    if (res.ok) setReported((s) => new Set(s).add(id));
  }
  const [onlyLive, setOnlyLive] = useState(false);
  const [showCrew, setShowCrew] = useState(false);
  const [confirmedOnly, setConfirmedOnly] = useState(false);
  const [hideApplied, setHideApplied] = useState(false);
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<Match | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [agentBusy, setAgentBusy] = useState(false);
  const [limit, setLimit] = useState(PAGE);

  async function runMyAgent() {
    setAgentBusy(true);
    try {
      const res = await fetch("/api/agent/daily", { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "The agent couldn't run.");
      const sent = (j.sent ?? []).filter((r: { status: string }) => r.status === "sent").map((r: { channel: string }) => r.channel);
      setToast(j.acted?.length ? `Your agent did ${j.acted.length} thing${j.acted.length === 1 ? "" : "s"}${sent.length ? ` and messaged you on ${sent.join(" + ")}` : ""}.` : "Your agent checked everything: nothing new since its last run.");
      router.refresh();
    } catch (e) {
      setToast(friendlyError(e));
    }
    setAgentBusy(false);
    setTimeout(() => setToast(null), 4500);
  }

  useEffect(() => {
    try {
      const seen = localStorage.getItem(`qadam-intro-${session.email}`);
      // On a phone the full-screen intro just hides the feed; skip it there.
      if (!seen && !window.matchMedia("(max-width: 720px)").matches) {
        setShowIntro(true);
        localStorage.setItem(`qadam-intro-${session.email}`, "1");
      }
    } catch {}
  }, [session.email]);

  const typeCounts = useMemo(() => {
    const c: Record<string, number> = { all: matches.length };
    for (const m of matches) c[m.type] = (c[m.type] ?? 0) + 1;
    return c;
  }, [matches]);
  const filtered = useMemo(() => matches.filter((m) => {
    if (typeFilter !== "all" && m.type !== typeFilter) return false;
    if (onlyLive && !m.isLive) return false;
    if (confirmedOnly && !m.confirmed) return false;
    if (hideApplied && m.submitted) return false;
    const q = query.trim().toLowerCase();
    if (q && !`${m.title} ${m.org} ${m.summary} ${m.country}`.toLowerCase().includes(q)) return false;
    if (timeFilter !== "all") {
      const cap = Number(timeFilter);
      if (m.daysLeft === null) return false;
      if (m.daysLeft > cap) return false;
    }
    return true;
  }), [matches, typeFilter, timeFilter, onlyLive, confirmedOnly, hideApplied, query]);
  useEffect(() => setLimit(PAGE), [typeFilter, timeFilter, onlyLive, confirmedOnly, hideApplied, query]);

  async function prepareAll() {
    setPending("prepare");
    try {
      const r = await fetch("/api/autoapply", { method: "POST" });
      const b = await r.json();
      setToast(b.prepared ? `Added ${b.prepared} to My applications.` : "Your strong matches are already in My applications.");
      router.push("/applications");
    } catch (e) { setToast(friendlyError(e)); }
    setPending(null);
    setTimeout(() => setToast(null), 4500);
  }

  const types = ["all", "scholarship", "fellowship", "internship", "hackathon", "program", "grant"].filter((t) => typeCounts[t] || t === "all");

  return (
    <>
      <AnimatePresence>
        {showCrew && <CrewTrace onClose={() => { setShowCrew(false); router.refresh(); }} />}
      </AnimatePresence>

      <AnimatePresence>
        {showIntro && <IntroOverlay stats={stats} onDone={() => setShowIntro(false)} />}
      </AnimatePresence>

      <Topbar session={session} />
      <Chat />

      <motion.main
        className="wrap"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: easeOut, delay: showIntro ? 0 : 0 }}
      >
        <div className="two-col">
          <div>
            <section className="lead">
              <div className="kicker">Daily edition · Agent brief</div>
              <h1>
                Hi {firstName}, <em>{stats.matches}</em> opportunities match you today.
              </h1>
              <p>
                The agent swept {stats.sources} feeds and {stats.totalScanned} listings, scored each against your profile,
                and {stats.prepared > 0 ? `prepared ${stats.prepared} application plan${stats.prepared === 1 ? "" : "s"}` : "is waiting for you to kick off the first batch"}. Write each one yourself from its plan, then submit on the official site.
              </p>
            </section>

            <section className="today" aria-label="Today for you">
              <div className="today-card scam">
                <div className="today-k">🛡️ Scam shield</div>
                <div className="today-v">
                  {scams.count > 0
                    ? <><b className="num">{scams.count}</b> fake post{scams.count === 1 ? "" : "s"} caught by students</>
                    : <>Got a WhatsApp forward? Check it before you pay anyone.</>}
                </div>
                {scams.latest && <div className="today-s">Latest: “{scams.latest.title}”</div>}
                <Link href="/check" className="today-a">Check a post →</Link>
              </div>
              <div className="today-card agent">
                <div className="today-k">🤖 Your agent</div>
                <div className="today-v">{agentLog[0] ? agentLog[0].text : "Works every morning: new matches, plans, deadline nudges."}</div>
                {agentLog[0] && <div className="today-s" suppressHydrationWarning>{timeAgo(agentLog[0].at)}{agentLog[0].by === "daily" ? " · on its own" : ""}</div>}
                <button className="today-a" onClick={runMyAgent} disabled={agentBusy}>{agentBusy ? "Working…" : "Run it now →"}</button>
              </div>
              <div className="today-card soon">
                <div className="today-k">⏰ Closing soon</div>
                <div className="today-v"><b className="num">{stats.closingSoon}</b> of your matches close within 30 days</div>
                <button className="today-a" onClick={() => setTimeFilter("30")}>Show them →</button>
              </div>
              <div className="today-card ask">
                <div className="today-k">💬 Ask in your language</div>
                <div className="today-v">“Germany mein fully funded masters dhoondo aur plan bana do”</div>
                <button className="today-a" onClick={() => window.dispatchEvent(new CustomEvent("qadam:ask"))}>Ask now →</button>
              </div>
            </section>

            <motion.section
              className="stat-strip"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1, ease: easeOut }}
            >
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
            </motion.section>

            <div className="filter-bar">
              <span className="label">Type</span>
              {types.map((t) => (
                <button key={t} className={`chip ${typeFilter === t ? "active" : ""}`} onClick={() => setTypeFilter(t)}>
                  {t === "all" ? "All" : t[0].toUpperCase() + t.slice(1)}
                  <span className="count">{typeCounts[t] ?? 0}</span>
                </button>
              ))}
              <span className="label" style={{ marginLeft: 10 }}>Closing in</span>
              {([["all", "any"], ["30", "30 days"], ["14", "14 days"], ["7", "7 days"]] as const).map(([v, l]) => (
                <button key={v} className={`chip ${timeFilter === v ? "active" : ""}`} onClick={() => setTimeFilter(v)}>{l}</button>
              ))}
              <button className={`chip ${onlyLive ? "active" : ""}`} aria-pressed={onlyLive} onClick={() => setOnlyLive((v) => !v)}>Live today</button>
              <button className={`chip ${confirmedOnly ? "active" : ""}`} aria-pressed={confirmedOnly} onClick={() => setConfirmedOnly((v) => !v)}>Confirmed fits only</button>
              <button className={`chip ${hideApplied ? "active" : ""}`} aria-pressed={hideApplied} onClick={() => setHideApplied((v) => !v)}>Hide applied</button>
              <input className="feed-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search: country, field, organisation" aria-label="Search the feed" />
              <div className="right">{filtered.length} showing · press <kbd style={{ padding: "1px 5px", border: "1px solid var(--line)", borderRadius: 4, background: "var(--paper-2)" }}>⌘ K</kbd></div>
            </div>

            <div className="sec">
              <h2>The Feed <span className="mono">· RANKED BY FIT</span></h2>
              <div className="ruled" />
              <div className="right" suppressHydrationWarning>Updated {timeAgo(runs[0]?.at)}</div>
            </div>

            {filtered.length === 0 ? (
              <div className="empty">
                <h2 style={{ fontFamily: "var(--serif)", fontSize: 22, marginBottom: 8, color: "var(--ink)" }}>Nothing matches these filters</h2>
                <p style={{ color: "var(--muted)" }}>Clear a chip, or press <kbd>⌘ K</kbd> to search.</p>
              </div>
            ) : (
              <div className="feed-list">
                {filtered.slice(0, limit).map((m, i) => (
                  <motion.article
                    key={m.id}
                    className={`row${m.isLive ? " live" : ""}`}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: Math.min(i, 8) * 0.045, ease: easeOut }}
                    whileHover={{ y: -2 }}
                    onMouseMove={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      (e.currentTarget as HTMLElement).style.setProperty("--mx", `${e.clientX - r.left}px`);
                      (e.currentTarget as HTMLElement).style.setProperty("--my", `${e.clientY - r.top}px`);
                    }}
                  >
                    <div className="row-main">
                      <div className="title-line">
                        <h3><Link href={`/opportunity/${m.id}`}>{m.title}</Link></h3>
                        <span className="type-pill">{m.type}</span>
                        {m.isLive && <span className="live-pill">● Live today</span>}
                        {m.confirmed === false && <span className="live-pill check-pill" title="The listing doesn't say who can apply. Check the official page.">Check who can apply</span>}
                        {m.submitted && <span className="live-pill submitted-pill">✓ Submitted</span>}
                        {!!m.shares && <span className="live-pill shared-pill">Shared by {m.shares} student{m.shares === 1 ? "" : "s"}</span>}
                      </div>
                      <div className="org-line"><span>{m.org}</span> · {m.country} · {m.amount}</div>
                      <p className="summary">{m.summary}</p>
                      {m.daysLeft === null && m.deadlineNote && <p className="deadline-note">{m.deadlineNote}</p>}
                      <div className="why">
                        {m.reasons.map((r) => <span key={r}>{r}</span>)}
                      </div>
                      <div className="meta">
                        <span>No. <b className="num">{String(i + 1).padStart(2, "0")}</b></span>
                        {m.daysLeft !== null ? (
                          <span>Deadline <b className={m.daysLeft <= 14 ? "danger" : m.daysLeft <= 30 ? "warn" : ""}>{m.daysLeft} days</b></span>
                        ) : (
                          <span title={m.deadlineNote}>Deadline <b>{m.isLive ? "See listing" : m.deadlineNote ? "Not announced" : "Check official page"}</b></span>
                        )}
                        {m.matchedSkills.length > 0 && <span>Skills <b className="brand num">{m.matchedSkills.length} match{m.matchedSkills.length === 1 ? "" : "es"}</b></span>}
                      </div>
                    </div>
                    <div className="row-side">
                      <div className="score-big num">{m.score}</div>
                      <button className="btn sm" onClick={() => setPreview(m)}>Preview</button>
                      <Link href={`/opportunity/${m.id}`} className="open">Open pack →</Link>
                      {!!m.shares && (reported.has(m.id)
                        ? <span className="muted report-done">Reported, thank you</span>
                        : <button className="btn sm ghost report-btn" title="Scam, wrong details or already closed" onClick={() => report(m.id)}>Report</button>)}
                    </div>
                  </motion.article>
                ))}
                {filtered.length > limit && (
                  <button className="btn show-more" onClick={() => setLimit((l) => l + PAGE)}>
                    Show {Math.min(PAGE, filtered.length - limit)} more · {filtered.length - limit} left
                  </button>
                )}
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
              Qadam never submits for you: you apply yourself on each official site.
            </p>
          </div>

          <aside className="aside">
            <motion.div
              className="panel"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.1, ease: easeOut }}
            >
              <h3><span className="dot" /> Agent · Live</h3>
              <div className="q-kpi"><span>Scanned</span><b className="num">{stats.totalScanned}</b></div>
              <div className="q-kpi"><span>Prepared packs</span><b className="num">{queueCount}</b></div>
              <div className="q-kpi"><span>Fit threshold</span><b className="num">{queueThreshold}</b></div>
            </motion.div>
            <motion.div
              className="panel"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.18, ease: easeOut }}
            >
              <h3>Actions</h3>
              <div className="actions">
                <RefreshMatches />
                <button className="btn" onClick={() => setShowCrew(true)}>▶ Watch the six agents work</button>
                <Link className="btn" href="/check">Check a post from Instagram / LinkedIn</Link>
                <Link className="btn" href="/reminders">🔔 Deadline reminders</Link>
                <button className="btn accent" onClick={prepareAll} disabled={pending === "prepare" || matches.length === 0}>
                  {pending === "prepare" ? "Adding…" : "Add my strong matches to my applications"}
                </button>
              </div>
            </motion.div>
            <motion.div
              className="panel"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.26, ease: easeOut }}
            >
              <h3>Your agent</h3>
              {agentLog.length === 0 ? (
                <p className="small muted">Every morning Qadam looks for new matches, prepares your plans and reminds you before deadlines. Ask it anything with <b>Ask Qadam</b>.</p>
              ) : (
                <ul className="timeline-mini agent-log">
                  {agentLog.map((a) => (
                    <li key={a.at + a.text}>
                      <time suppressHydrationWarning>{formatWhen(a.at)}</time>
                      <span>{a.oppId ? <Link href={`/opportunity/${encodeURIComponent(a.oppId)}`}>{a.text}</Link> : a.text}{a.by === "daily" && <span className="muted"> · on its own</span>}</span>
                    </li>
                  ))}
                </ul>
              )}
              <button className="btn sm" style={{ marginTop: 10 }} onClick={runMyAgent} disabled={agentBusy}>{agentBusy ? "Agent working…" : "Run my agent now"}</button>
            </motion.div>
            <motion.div
              className="panel"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.3, ease: easeOut }}
            >
              <h3>Activity</h3>
              {runs.length === 0 ? (
                <p className="small muted">No runs yet. Press ⌘K → "Pull new opportunities now".</p>
              ) : (
                <ul className="timeline-mini">
                  {runs.map((r) => (
                    <li key={r.at}>
                      <time suppressHydrationWarning>{formatTime(r.at)}</time>
                      <span>
                        {r.found > 0 ? `Discovered ${r.found} new opportunit${r.found === 1 ? "y" : "ies"}` : "Sweep completed, no new items"}
                        {r.errors > 0 && <span className="muted"> · {r.errors} source(s) unreachable</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </motion.div>
          </aside>
        </div>

        <AnimatePresence>
          {preview && (
            <>
              <motion.div
                className="sheet-scrim"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                onClick={() => setPreview(null)}
              />
              <motion.aside
                className="sheet"
                initial={{ x: 40, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 40, opacity: 0 }}
                transition={{ duration: 0.25, ease: easeOut }}
                role="dialog"
                aria-label={`${preview.title} preview`}
              >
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
                  <section><h3>Fit</h3><div className="big-score num">{preview.score}<sup>/100</sup></div></section>
                  <section><h3>Why this fits</h3><ul className="reasons">{preview.reasons.map((r) => <li key={r}>{r}</li>)}</ul></section>
                  <section><h3>Summary</h3><p>{preview.summary}</p></section>
                  <section><h3>Amount</h3><p>{preview.amount}</p></section>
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
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {toast && (
            <motion.div
              className="toast"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.2 }}
              role="status"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.main>
    </>
  );
}
