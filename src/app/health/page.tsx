import Link from "next/link";
import { healthReport, type Status } from "@/lib/health";
import { currentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const HEADLINE: Record<Status, string> = {
  ok: "All systems go.",
  warn: "Running, with fallbacks.",
  down: "Something needs attention.",
};
const MARK: Record<Status, string> = { ok: "●", warn: "◐", down: "✕" };

export default async function HealthPage({ searchParams }: { searchParams: Promise<{ refresh?: string }> }) {
  const { refresh } = await searchParams;
  const session = await currentSession();
  // A forced re-check is a real Gemini call: only signed-in visitors can trigger one.
  const report = await healthReport({ forceGemini: refresh === "1" && Boolean(session) });

  return (
    <main className="wrap health" style={{ maxWidth: 880 }}>
      <Link className="back" href={session ? "/feed" : "/"}>← {session ? "Back to the feed" : "Home"}</Link>
      <div className="kicker" style={{ marginTop: 18 }}>System status · checked {report.at.slice(11, 16)} UTC{report.version ? ` · build ${report.version}` : ""}</div>
      <h1 className="display" style={{ fontSize: 46, margin: "10px 0 8px" }}>{HEADLINE[report.status]}</h1>
      <p className="muted" style={{ maxWidth: 620 }}>
        Every agent has a fallback: no AI key means the offline advisor and template drafts, a quiet feed means the last good sweep, no database means signed cookies. This page shows which path each part is on right now.
      </p>

      <section className="status-list">
        {report.checks.map((c) => (
          <div key={c.id} className={`status-row ${c.status}`}>
            <span className={`status-dot ${c.status}`} aria-label={c.status}>{MARK[c.status]}</span>
            <div className="status-main">
              <div className="status-head"><b>{c.label}</b><span>{c.summary}</span></div>
              {c.fix && <div className="status-fix">{c.fix}</div>}
              {c.detail && (session || c.status === "ok") && <pre className="status-detail">{c.detail}</pre>}
            </div>
          </div>
        ))}
      </section>

      <section className="panel" style={{ marginTop: 26 }}>
        <h3 style={{ marginBottom: 6 }}>Feed sources</h3>
        <p className="small muted" style={{ marginBottom: 12 }}>
          {report.lastSweep
            ? `Last sweep ${report.lastSweep.ageMinutes < 60 ? `${report.lastSweep.ageMinutes} min` : `${Math.round(report.lastSweep.ageMinutes / 60)} h`} ago (${report.lastSweep.trigger ?? "manual"}) · ${report.lastSweep.found} new · ${report.lastSweep.items} live listings stored`
            : "No sweep yet."}
        </p>
        <table className="src-table">
          <thead><tr><th>Source</th><th>Status</th><th>Kept</th><th>Time</th></tr></thead>
          <tbody>
            {report.sources.map((s) => (
              <tr key={s.name}>
                <td>{s.name}</td>
                <td>{s.ok === null ? <span className="muted">not run</span> : s.ok ? "Up" : <span title={s.error}>Down{s.error ? ` · ${s.error.slice(0, 40)}` : ""}</span>}</td>
                <td className="num">{s.ok ? s.kept : "—"}</td>
                <td className="num">{s.ms !== null ? `${(s.ms / 1000).toFixed(1)}s` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}>
        <Link className="btn" href="/health?refresh=1">Re-check Gemini now</Link>
        <a className="btn ghost" href="/api/health">Raw JSON</a>
      </div>
    </main>
  );
}
