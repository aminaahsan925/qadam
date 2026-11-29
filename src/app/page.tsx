import Link from "next/link";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { rankFeed } from "@/lib/matcher";
import { getProfile } from "@/lib/store";
import { allOpportunities } from "@/lib/discovery";
import { readQueue } from "@/lib/autoapply";
import FeedActions from "./FeedActions";

export const dynamic = "force-dynamic";

function formatAgo(iso?: string) {
  if (!iso) return "never";
  const diff = Date.now() - Date.parse(iso);
  const h = Math.floor(diff / 36e5);
  if (h < 1) return `${Math.max(1, Math.floor(diff / 6e4))} min ago`;
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default async function FeedPage() {
  const profile = await getProfile();
  const { opportunities, discovered, lastRun } = await allOpportunities(OPPORTUNITIES);
  const queue = await readQueue();
  const feed = rankFeed(profile, opportunities, new Date());
  const eligible = feed.filter((m) => m.eligible);
  const closingSoon = eligible.filter((m) => m.daysLeft !== null && m.daysLeft <= 30).length;
  const best = eligible[0]?.score ?? 0;
  const firstName = profile.name.split(" ")[0];
  const discoveredIds = new Set(discovered.map((d) => d.opportunity.id));
  const freshToday = discovered.filter(
    (d) => Date.now() - Date.parse(d.discoveredAt) < 28 * 60 * 60 * 1000,
  ).length;

  return (
    <main className="wrap">
      <section className="hero">
        <div className="eyebrow">Opportunity agent · Running daily</div>
        <h1>
          Hi {firstName}, here is <em>what you qualify for</em>
        </h1>
        <p>
          The agent sweeps the web every day, matches new opportunities to your profile, and auto-prepares a
          complete application pack for each one. You review and submit on the official site.
        </p>
        <div className="stats">
          <div className="stat"><b>{eligible.length}</b><span>Matches</span></div>
          <div className="stat"><b>{queue.records.length}</b><span>Packs prepared</span></div>
          <div className="stat"><b>{best}</b><span>Best fit</span></div>
          <div className="stat"><b>{closingSoon}</b><span>Closing in 30d</span></div>
        </div>
      </section>

      <ol className="timeline" aria-label="Agent pipeline">
        <li className="done"><b><span className="num">1</span>Discover</b><span>{opportunities.length} opportunities · last pull {formatAgo(lastRun?.at)}</span></li>
        <li className="done"><b><span className="num">2</span>Match</b><span>{eligible.length} eligible for you</span></li>
        <li className={queue.records.length ? "done" : ""}><b><span className="num">3</span>Draft</b><span>{queue.records.length} packs auto-prepared</span></li>
        <li className={queue.records.length ? "done" : ""}><b><span className="num">4</span>Ready</b><span>Review, then submit yourself</span></li>
      </ol>

      <FeedActions
        freshToday={freshToday}
        preparedCount={queue.records.length}
        eligibleCount={eligible.length}
        lastRunAt={lastRun?.at ?? null}
        threshold={queue.threshold}
      />

      {eligible.length === 0 ? (
        <div className="panel empty">
          <h2>No matches yet</h2>
          <p>Update your profile with your degree level, CGPA and skills to see what you qualify for.</p>
          <Link className="btn primary" href="/profile" style={{ marginTop: 12 }}>Update profile</Link>
        </div>
      ) : (
        <>
          <div className="section-head">
            <h2>Your matches</h2>
            <span className="count">Ranked by fit, then by deadline</span>
          </div>
          <div className="grid">
            {eligible.map((m) => {
              const isLive = discoveredIds.has(m.opportunity.id);
              return (
                <article className="card" key={m.opportunity.id}>
                  <div className="card-head">
                    <div>
                      <h3 className="card-title"><Link href={`/opportunity/${m.opportunity.id}`}>{m.opportunity.title}</Link></h3>
                      <div className="org">{m.opportunity.org}</div>
                    </div>
                    <div className="score" title="Fit score out of 100">
                      <small>Fit</small><b>{m.score}</b>
                    </div>
                  </div>
                  <div className="tags">
                    <span className="tag type">{m.opportunity.type}</span>
                    {isLive && <span className="tag live">● Live today</span>}
                    {m.daysLeft !== null ? (
                      <span className={m.daysLeft <= 14 ? "tag danger" : m.daysLeft <= 30 ? "tag warn" : "tag"}>
                        {m.daysLeft} days left
                      </span>
                    ) : (
                      <span className="tag">Rolling</span>
                    )}
                    <span className="tag">{m.opportunity.amount}</span>
                  </div>
                  <p className="summary">{m.opportunity.summary}</p>
                  <ul className="reasons">
                    {m.reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}
                  </ul>
                  <div className="card-foot">
                    <span className="small muted">{m.matchedSkills.length ? `${m.matchedSkills.length} skill match${m.matchedSkills.length > 1 ? "es" : ""}` : "Profile fit"}</span>
                    <Link className="btn primary" href={`/opportunity/${m.opportunity.id}`}>Open pack →</Link>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {feed.some((m) => !m.eligible) && (
        <details className="panel" style={{ marginTop: 28 }}>
          <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 15, color: "var(--ink)" }}>
            Not a fit right now ({feed.filter((m) => !m.eligible).length})
          </summary>
          <ul className="doc-list" style={{ marginTop: 16 }}>
            {feed.filter((m) => !m.eligible).map((m) => (
              <li key={m.opportunity.id}>
                <span>{m.opportunity.title}</span>
                <span className="small muted">{m.blockers.join("; ")}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="disclaimer">
        <strong>How the agent works:</strong> discovery pulls public RSS feeds daily (scholars4dev, opportunity desk, Google News and more). Auto-apply prepares every pack above a fit threshold. Scholarship portals don't accept automated submissions, so Khamyabi stops at ready-to-submit — you click submit on the real site. Deadlines change every cycle; always verify on the official page.
      </p>
    </main>
  );
}
