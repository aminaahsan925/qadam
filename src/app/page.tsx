import Link from "next/link";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { rankFeed } from "@/lib/matcher";
import { getProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function FeedPage() {
  const profile = await getProfile();
  const feed = rankFeed(profile, OPPORTUNITIES, new Date());
  const eligible = feed.filter((m) => m.eligible);
  const closingSoon = eligible.filter((m) => m.daysLeft !== null && m.daysLeft <= 30).length;
  const best = eligible[0]?.score ?? 0;
  const firstName = profile.name.split(" ")[0];

  return (
    <main className="wrap">
      <section className="hero">
        <div className="eyebrow">Opportunity agent · Live</div>
        <h1>
          Hi {firstName}, here is <em>what you qualify for</em>
        </h1>
        <p>
          The agent checked {OPPORTUNITIES.length} opportunities against your profile, ranked the ones that fit,
          and can draft a complete, ready-to-submit application for any of them.
        </p>
        <div className="stats">
          <div className="stat"><b>{eligible.length}</b><span>Matches</span></div>
          <div className="stat"><b>{best}</b><span>Best fit</span></div>
          <div className="stat"><b>{closingSoon}</b><span>Closing in 30d</span></div>
          <div className="stat"><b>{OPPORTUNITIES.length}</b><span>In the store</span></div>
        </div>
      </section>

      <ol className="timeline" aria-label="Agent pipeline">
        <li className="done"><b><span className="num">1</span>Discover</b><span>Opportunity store checked</span></li>
        <li className="done"><b><span className="num">2</span>Match</b><span>Eligibility and fit scored</span></li>
        <li className={eligible.length ? "done" : ""}><b><span className="num">3</span>Draft</b><span>Statement and PDF/DOCX</span></li>
        <li className={eligible.length ? "done" : ""}><b><span className="num">4</span>Ready</b><span>Review, then submit yourself</span></li>
      </ol>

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
            {eligible.map((m) => (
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
                  <Link className="btn primary" href={`/opportunity/${m.opportunity.id}`}>Draft application →</Link>
                </div>
              </article>
            ))}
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
        <strong>How to read this page:</strong> deadlines and eligibility come from a curated seed list and can change.
        Always confirm on the official programme page before you submit. Khamyabi prepares applications and stops at
        ready-to-submit — it never submits for you.
      </p>
    </main>
  );
}
