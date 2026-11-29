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

  return (
    <main className="wrap">
      <section className="hero">
        <h1>Hi {profile.name.split(" ")[0]}, here is what you qualify for</h1>
        <p>
          The agent checked {OPPORTUNITIES.length} opportunities against your profile, ranked the ones that fit, and can
          draft a complete application for any of them.
        </p>
        <div className="stats">
          <div className="stat"><b>{eligible.length}</b><span>matches for you</span></div>
          <div className="stat"><b>{best}</b><span>best fit score</span></div>
          <div className="stat"><b>{closingSoon}</b><span>closing in 30 days</span></div>
        </div>
      </section>

      <ol className="timeline" aria-label="Agent pipeline">
        <li className="done"><b>1. Discover</b>Opportunity store checked</li>
        <li className="done"><b>2. Match</b>Eligibility and fit scored</li>
        <li className={eligible.length ? "done" : ""}><b>3. Draft</b>Statement and PDF/DOCX on demand</li>
        <li className={eligible.length ? "done" : ""}><b>4. Ready</b>Review, then submit yourself</li>
      </ol>

      {eligible.length === 0 ? (
        <div className="panel empty">
          <h2>No matches yet</h2>
          <p>Update your profile with your CGPA, degree level and skills to see what you qualify for.</p>
          <Link className="btn primary" href="/profile">Update profile</Link>
        </div>
      ) : (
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
                <span className="tag">{m.opportunity.amount}</span>
                {m.daysLeft !== null && (
                  <span className={m.daysLeft <= 14 ? "tag danger" : m.daysLeft <= 30 ? "tag warn" : "tag"}>
                    {m.daysLeft} days left
                  </span>
                )}
                {m.daysLeft === null && <span className="tag">Rolling</span>}
              </div>
              <p className="small muted" style={{ margin: 0 }}>{m.opportunity.summary}</p>
              <ul className="reasons">
                {m.reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}
              </ul>
              <div className="card-foot">
                <span className="small muted">{m.matchedSkills.length ? `${m.matchedSkills.length} skill match${m.matchedSkills.length > 1 ? "es" : ""}` : "Profile fit"}</span>
                <Link className="btn primary" href={`/opportunity/${m.opportunity.id}`}>Draft application</Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {feed.some((m) => !m.eligible) && (
        <details className="panel" style={{ marginTop: 20 }}>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>
            Not a fit right now ({feed.filter((m) => !m.eligible).length})
          </summary>
          <ul className="doc-list" style={{ marginTop: 12 }}>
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
        Deadlines and eligibility come from a curated seed list and can change. Always confirm on the official page before you submit.
        Khamyabi prepares applications and stops at ready-to-submit. It never submits for you.
      </p>
    </main>
  );
}
