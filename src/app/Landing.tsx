import Link from "next/link";
import Mascot from "./Mascot";
import "./landing.css";

type Tone = "blue" | "green" | "violet" | "amber" | "pink" | "teal";

const I = {
  shield: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4" />,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.5" /></>,
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />,
  chat: <path d="M4 5h16v11H9l-5 4z M8 10h8 M8 13h5" />,
  doc: <path d="M6 3h9l4 4v14H6z M9 12h7 M9 16h5" />,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  check: <path d="M5 12l5 5 9-10" />,
};
const Icon = ({ d, size = 22 }: { d: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const Ico = ({ tone, d, size }: { tone: Tone; d: React.ReactNode; size?: number }) => (
  <span className={`ql-ico c-${tone}`}><Icon d={d} size={size} /></span>
);

const TRIO: { tone: Tone; d: React.ReactNode; title: string; line: string }[] = [
  { tone: "blue", d: I.shield, title: "Scam alarm", line: "Asked to pay a “fee” on JazzCash? Check it first." },
  { tone: "green", d: I.target, title: "Real matches only", line: "Only what fits your degree, CGPA and city." },
  { tone: "violet", d: I.bell, title: "Deadline buddy", line: "Reminders 7, 3 and 1 day before it closes." },
];

const FEATURES: { tone: Tone; d: React.ReactNode; title: string; line: string; tag: string }[] = [
  { tone: "blue", d: I.shield, title: "Scam check", line: "Fees, fake links, personal numbers: Qadam checks the post against Google and real sources, then tells you straight.", tag: "Seconds" },
  { tone: "green", d: I.target, title: "Honest matches", line: "Every “you qualify” comes from a rule about your degree, CGPA and city. If it doesn't fit, we say why.", tag: "Rule-checked" },
  { tone: "violet", d: I.bell, title: "Deadline reminders", line: "Qadam emails you before every deadline you care about, so nothing slips past you.", tag: "7 · 3 · 1 days" },
  { tone: "amber", d: I.chat, title: "Talk your way", line: "Ask in English, Urdu, Roman Urdu or Punjabi. Qadam answers the way you asked.", tag: "4 languages" },
  { tone: "pink", d: I.doc, title: "Application pack", line: "A statement plan, a document checklist and a PDF. Qadam guides you; the words stay yours.", tag: "PDF + DOCX" },
  { tone: "teal", d: I.spark, title: "Six helpers, one crew", line: "Scout, Curator, Matcher, Strategist, Scribe and Courier work together on Google Gemini.", tag: "Gemini" },
];

const STEPS: { tone: Tone; title: string; line: string }[] = [
  { tone: "blue", title: "Tell Qadam about you", line: "Degree, field, CGPA and city. Four taps, or just talk." },
  { tone: "green", title: "See what really fits", line: "Live listings, sorted by how well they fit you." },
  { tone: "violet", title: "Take it step by step", line: "A dated plan and reminders until you press submit." },
];

export default function Landing({ signedIn = false }: { signedIn?: boolean }) {
  const start = signedIn ? "/feed" : "/sign-in";
  return (
    <main className="ql">
      <nav aria-label="Main" className="ql-nav">
        <Link href="/" className="ql-brand"><span className="ql-logo" aria-hidden="true" />Qadam<span lang="ur" className="ur ql-ur">قدم</span></Link>
        <div className="ql-links">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <Link href="/check">Scam check</Link>
        </div>
        {signedIn ? (
          <Link href="/feed" className="ql-black">Open my feed</Link>
        ) : (
          <>
            <Link href="/sign-in" className="ql-signin">Sign in</Link>
            <Link href="/sign-in" className="ql-black">Get started</Link>
          </>
        )}
      </nav>

      <section className="ql-hero">
        <span aria-hidden="true" className="ql-dots l" />
        <span aria-hidden="true" className="ql-dots r" />
        <span className="ql-badge fu"><b>Free</b>Pakistan&apos;s AI scholarship buddy</span>
        <h1 className="fu" style={{ animationDelay: ".08s" }}>Your future shouldn&apos;t depend <br />on who you know.</h1>
        <p className="ql-sub fu" style={{ animationDelay: ".16s" }}>
          Qadam finds every scholarship, internship and fellowship you qualify for, checks that it&apos;s real, and walks you to the deadline. In English or Urdu.
        </p>
        <div className="ql-stage">
          <Mascot variant="bust" size={400} priority />
        </div>
        <form action="/check" method="get" className="ql-ask fu" style={{ animationDelay: ".32s" }} role="search">
          <Icon d={I.spark} size={20} />
          <input name="text" aria-label="Paste a post or ask Qadam" placeholder="Paste a scholarship post. Is it real or a scam?" />
          <button type="submit" aria-label="Check with Qadam">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{I.arrow}</svg>
          </button>
        </form>
        <p className="ql-hint">Free · Try it instantly with the demo, no sign-up needed</p>

        <div className="ql-trio">
          {TRIO.map((t, i) => (
            <div key={t.title} className="ql-mini fu" style={{ animationDelay: `${0.4 + i * 0.08}s` }}>
              <Ico tone={t.tone} d={t.d} />
              <div><b>{t.title}</b><span>{t.line}</span></div>
            </div>
          ))}
        </div>
      </section>

      <section id="features" className="ql-sec ql-white">
        <div className="ql-wrap">
          <div className="ql-center">
            <span className="ql-eyebrow">Features</span>
            <h2>From “where do I start?”<br />to “application sent.”</h2>
            <p className="ql-lead">Thousands of Pakistani students miss out every year: they hear too late, apply for the wrong one, or lose money to a fake post. Qadam fixes all three.</p>
          </div>
          <div className="ql-grid">
            {FEATURES.map((f) => (
              <div key={f.title} className="ql-card">
                <Mascot size={64} variant="head" className="ql-card-buddy" />
                <Ico tone={f.tone} d={f.d} />
                <h3>{f.title}</h3>
                <p>{f.line}</p>
                <span className={`tag c-${f.tone}`}>{f.tag}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="ql-sec">
        <div className="ql-wrap ql-split">
          <div>
            <span className="ql-eyebrow" style={{ color: "var(--pink)" }}>Scam check</span>
            <h2>Real scholarships<br />never ask you to pay.</h2>
            <p className="ql-lead">Fake “pay Rs 2,000 to confirm your seat” posts spread on WhatsApp every week. Paste one into Qadam and it tells you, in plain words, what&apos;s wrong before you lose a rupee.</p>
            <ul className="ql-list">
              <li><Ico tone="pink" d={I.check} size={16} />Spots fees, fake links and personal numbers</li>
              <li><Ico tone="blue" d={I.check} size={16} />Checks against official sources and Google</li>
              <li><Ico tone="green" d={I.check} size={16} />Works in English, Urdu and Roman Urdu</li>
            </ul>
            <div className="ql-btns"><Link href="/check" className="ql-btn dark">Check a post <Icon d={I.arrow} size={16} /></Link></div>
          </div>
          <div className="ql-phone" aria-label="Example scam check conversation">
            <div className="top"><span className="ql-logo" aria-hidden="true" /><span>Qadam<small>● Online</small></span></div>
            <div className="ql-bub me">HEC laptop scheme mein naam aa gaya, 2000 rupay EasyPaisa bhejne hain. Sahi hai?</div>
            <div className="ql-bub bot">
              <div className="ql-verdict"><span className="ql-score">25</span><b style={{ color: "var(--pink)" }}>Mashkook: lagta hai fraud</b></div>
              HEC laptop ke badle kabhi paise nahi leti. Koi raqam na bhejen aur apna CNIC share na karein.
            </div>
            <div className="ql-bub bot" style={{ fontSize: 13.5, color: "var(--ink2)" }}>Asli HEC scholarships yahan dekhein 👉 hec.gov.pk</div>
          </div>
        </div>
      </section>

      <section id="how" className="ql-sec ql-white">
        <div className="ql-wrap">
          <div className="ql-center">
            <span className="ql-eyebrow" style={{ color: "var(--green)" }}>How it works</span>
            <h2>Start in under a minute.<br />No fees. No agents. No connections.</h2>
          </div>
          <div className="ql-steps">
            {STEPS.map((s, i) => (
              <div key={s.title} className="ql-step">
                <span className={`n c-${s.tone}`}>{i + 1}</span>
                <b>{s.title}</b>
                <p>{s.line}</p>
              </div>
            ))}
          </div>
          <div className="ql-stats">
            <div className="ql-stat c-blue"><b>100+</b><span>live listings each sweep</span></div>
            <div className="ql-stat c-green"><b>0</b><span>invented eligibility claims</span></div>
            <div className="ql-stat c-violet"><b>4</b><span>languages</span></div>
            <div className="ql-stat c-amber"><b>6</b><span>AI helpers</span></div>
          </div>
        </div>
      </section>

      <section className="ql-sec">
        <div className="ql-wrap">
          <div className="ql-cta">
            <div>
              <span lang="ur" dir="rtl" className="ur">پہلا قدم</span>
              <h2>Talent is everywhere.<br />Now opportunity is too.</h2>
              <p className="ql-lead">Qadam means “step”. Take your first one today. It&apos;s free.</p>
              <div className="ql-btns">
                <Link href={start} className="ql-btn dark">{signedIn ? "Open my feed" : "Get started"} <Icon d={I.arrow} size={16} /></Link>
                <Link href="/sign-in" className="ql-btn light">Try the demo</Link>
              </div>
            </div>
            <Mascot variant="bust" size={250} />
          </div>
        </div>
      </section>

      <footer className="ql-foot">
        <div className="ql-wrap">
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="ql-logo" aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 8 }} />
            Qadam · Built with Google Gemini · Made in Pakistan
          </span>
          <nav aria-label="Footer"><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link><Link href="/health">Status</Link></nav>
        </div>
      </footer>
    </main>
  );
}
