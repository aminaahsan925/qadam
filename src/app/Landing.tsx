import Link from "next/link";
import "./landing.css";

const PROGRAMMES = ["HEC", "Chevening", "DAAD", "Fulbright", "PEEF", "Erasmus Mundus", "Google Summer of Code", "MEXT", "Türkiye Burslari", "CSC"];
const AGENTS = ["Scout", "Curator", "Matcher", "Strategist", "Scribe", "Courier"];
const STEPS = [
  { n: "1", title: "Tell us 4 things", line: "Degree, field, CGPA, city. Or just talk." },
  { n: "2", title: "Get real matches", line: "Checked with rules, never guessed." },
  { n: "3", title: "Follow your plan", line: "Dated steps and reminders until you submit." },
];
const CARDS = [
  { bg: "#E4EFE7", title: "Real matches only", line: "Every scholarship checked with rules against your degree, CGPA and city. Never guessed.", icon: "check" },
  { bg: "#FDF0DC", title: "A plan, not just links", line: "Dated steps, a statement outline and a document checklist for every deadline.", icon: "steps" },
  { bg: "#EFEAF6", title: "Always on time", line: "Friendly reminders by email 7, 3 and 1 day before every deadline. No date slips by.", icon: "bell" },
];

const Check = ({ color = "#0E4D3A", size = 18 }: { color?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
);
const Bell = ({ color }: { color: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" /></svg>
);
const StepsIcon = ({ color = "#A15C00" }: { color?: string }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h10M4 12h16M4 18h7" /><path d="M18 15l3 3-3 3" transform="translate(-3 -3)" /></svg>
);
const Sparkle = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="#0E4D3A" aria-hidden="true"><path d="M12 2l1.9 6.6L20.5 10l-6.6 1.9L12 18.5l-1.9-6.6L3.5 10l6.6-1.4L12 2z" /><path d="M19 15l.8 2.7L22.5 18.5l-2.7.8L19 22l-.8-2.7-2.7-.8 2.7-.8L19 15z" transform="scale(.8) translate(4 4)" /></svg>
);
const Arrow = ({ color = "#F9F4E8", size = 18 }: { color?: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

export default function Landing({ signedIn = false }: { signedIn?: boolean }) {
  const start = signedIn ? "/feed" : "/sign-in";
  return (
    <main className="ql">
      <nav aria-label="Main" className="ql-nav">
        <Link href="/" className="ql-brand">
          <span className="ql-mark ur">قدم</span>
          <b>Qadam</b>
        </Link>
        <div className="ql-links">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <Link href="/check">Scam check</Link>
        </div>
        {signedIn ? (
          <Link href="/feed" className="ql-dark">Open feed</Link>
        ) : (
          <>
            <Link href="/sign-in" className="ql-signin">Sign in</Link>
            <Link href="/sign-in" className="ql-dark">Get started</Link>
          </>
        )}
      </nav>

      <section className="ql-hero">
        <span className="ql-pill fu"><span>New</span>Check any post before you pay</span>
        <h1 className="fu" style={{ animationDelay: ".08s" }}>Your next step,<br /><em>found for you.</em></h1>
        <p className="ql-lead fu" style={{ animationDelay: ".16s" }}>
          Your friendly guide to scholarships and fellowships. Real matches you truly qualify for, scam checks in seconds, and a plan to every deadline, in English, Urdu, Roman Urdu or Punjabi.
        </p>

        <div className="ql-mascot fu" style={{ animationDelay: ".24s" }}>
          <span aria-hidden="true" className="ql-dots l" />
          <span aria-hidden="true" className="ql-dots r" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mascot.webp" alt="Qadam, a friendly green guide with a backpack and a map, taking a step forward" width={1000} height={750} />
          <div className="ql-float2 a fl">
            <span className="ql-ico" style={{ background: "#E4EFE7" }}><Check /></span>
            <span><b>Chevening</b><small>Verified source</small></span>
          </div>
          <div className="ql-float2 b fl" style={{ animationDelay: "-3s" }}>
            <span className="ql-ring">0</span>
            <span><b style={{ color: "#8E1F18" }}>Likely a scam</b><small>JazzCash fee post</small></span>
          </div>
        </div>

        <Link href={start} className="ql-ask fu" style={{ animationDelay: ".32s" }}>
          <Sparkle />
          <span>Ask Qadam anything...</span>
          <span className="ql-askgo"><Arrow /></span>
        </Link>

        <div className="ql-ctas fu" style={{ animationDelay: ".4s" }}>
          <Link href={start} className="ql-btn dark">
            {signedIn ? "Open your feed" : "Start in 4 taps"}
            <Arrow size={16} />
          </Link>
          <Link href="/sign-in" className="ql-btn soft">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="#12211A" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            Try the demo
          </Link>
        </div>

        <div className="ql-cards3 fu" style={{ animationDelay: ".48s" }}>
          {CARDS.map((c) => (
            <div className="ql-card3 lift" key={c.title}>
              <span className="ql-chip" style={{ background: c.bg }}>
                {c.icon === "check" ? <Check /> : c.icon === "bell" ? <Bell color="#5B4A8A" /> : <StepsIcon />}
              </span>
              <b>{c.title}</b>
              <p>{c.line}</p>
            </div>
          ))}
        </div>
      </section>

      <section aria-label="Programmes Qadam tracks" className="ql-marquee">
        <div>
          {[...PROGRAMMES, ...PROGRAMMES].map((p, i) => <span key={i} aria-hidden={i >= PROGRAMMES.length}>{p}</span>)}
        </div>
      </section>

      <section id="features" className="ql-sec ql-wrap">
        <div className="ql-head">
          <h2>Everything a counsellor does. <em>In your pocket.</em></h2>
          <Link href={start} className="ql-out">Get started</Link>
        </div>

        <div className="ql-bento">
          <Link href="/check" className="ql-t s3 r2 ql-chat lift">
            <span className="ql-kick">Scam shield</span>
            <h3>Not sure it&apos;s real? Just paste it.</h3>
            <div className="ql-msgs">
              <div className="ql-me">HEC laptop scheme mein naam aa gaya, 2000 rupay EasyPaisa bhejne hain. Sahi hai?</div>
              <div className="ql-reply">
                <div className="ql-dots2 typ" aria-hidden="true">
                  <span className="dot" /><span className="dot" style={{ animationDelay: ".2s" }} /><span className="dot" style={{ animationDelay: ".4s" }} />
                </div>
                <div className="ql-bot cyc">
                  <b>Mashkook · 25/100</b>
                  <span>HEC kabhi laptop ke badle paise nahi leti. Koi raqam na bhejen.</span>
                </div>
              </div>
            </div>
          </Link>

          <div className="ql-t s3 row lift">
            <div className="grow1">
              <span className="ql-kick">Honest matches</span>
              <h3>Only what you truly qualify for.</h3>
            </div>
            <div className="ql-match">
              <div><i style={{ background: "#0E4D3A", color: "#F9F4E8" }}>70</i>HEC Need-Based</div>
              <div><i style={{ background: "#2D6B57", color: "#F9F4E8" }}>61</i>CSC China</div>
              <div style={{ background: "#FBE9E7", color: "#8E1F18" }}><i style={{ background: "#F0DAD7" }}>—</i>Chevening: degree first</div>
            </div>
          </div>

          <div className="ql-t s2 col lift" style={{ background: "#E4EFE7" }}>
            <span className="ql-kick">Your language</span>
            <h3 style={{ fontSize: 22 }}>Speak the way you speak.</h3>
            <div className="ql-langs">
              <span>English</span>
              <span style={{ background: "#0E4D3A", color: "#F9F4E8" }}>Roman Urdu</span>
              <span lang="ur" className="ur" style={{ padding: "2px 14px", fontSize: 16 }}>اردو</span>
              <span lang="pa" className="ur" style={{ padding: "2px 14px", fontSize: 16 }}>پنجابی</span>
            </div>
          </div>

          <div className="ql-t s1 col lift" style={{ background: "#F3C98B", padding: 22, justifyContent: "space-between", color: "#4A2A00" }}>
            <Bell color="#4A2A00" />
            <b className="ql-bignum">7·3·1</b>
            <small style={{ fontSize: 13, fontWeight: 600 }}>day reminders by email</small>
          </div>

          <div className="ql-t s3 col lift">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
              <h3>A plan to every deadline</h3>
              <small style={{ fontSize: 13, color: "#5B6B63" }}>Example · 33 days</small>
            </div>
            <div className="ql-bar"><div className="grow" /></div>
            <div className="ql-steps4">
              <div><b style={{ color: "#0E4D3A" }}>Week 1</b>Pick university</div>
              <div><b style={{ color: "#0E4D3A" }}>Week 1</b>Ask referees</div>
              <div><b style={{ color: "#5B6B63" }}>Week 2</b>Attest transcripts</div>
              <div><b style={{ color: "#5B6B63" }}>Week 3</b>Study plan</div>
            </div>
          </div>

          <div className="ql-t s3 col lift" style={{ background: "#0E4D3A", color: "#F9F4E8" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <h3>Six agents, one crew</h3>
              <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#CFE3D8" }}>
                <span className="ql-live pulse" style={{ background: "#6FD3A2" }} />Powered by Gemini
              </span>
            </div>
            <div className="ql-agents">
              {AGENTS.map((a) => <span key={a}><Check color="#6FD3A2" size={14} />{a}</span>)}
            </div>
          </div>

          <div className="ql-t s6 row lift">
            <div className="grow1">
              <span className="ql-kick">Application pack</span>
              <h3>Statement plan, checklist, PDF.</h3>
              <p style={{ margin: 0, color: "#3E5049", fontSize: 15, lineHeight: 1.5, maxWidth: 520 }}>
                Qadam plans your statement and tracks every document. The words stay yours.
              </p>
            </div>
            <div className="ql-doc" aria-hidden="true">
              <span className="back" />
              <span className="front">
                <i style={{ height: 8, width: "70%", background: "#0E4D3A" }} />
                <i style={{ width: "90%" }} /><i style={{ width: "80%" }} /><i style={{ width: "86%" }} />
                <span className="pdf">PDF</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="ql-how">
        <div className="ql-sec ql-wrap">
          <h2>Three steps. <em>That&apos;s it.</em></h2>
          <div className="ql-3">
            {STEPS.map((s) => (
              <div key={s.n} className="lift">
                <span className="n">{s.n}</span>
                <div><b>{s.title}</b><p>{s.line}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="ql-sec ql-wrap">
        <div className="ql-cta">
          <span aria-hidden="true" className="glow" />
          <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 18 }}>
            <span lang="ur" dir="rtl" className="ur" style={{ alignSelf: "flex-start" }}>پہلا قدم</span>
            <h2>Take your <em>first step</em> today.</h2>
            <div className="ql-ctas">
              <Link href={start} className="ql-btn lift" style={{ background: "#F9F4E8", color: "#12211A", fontWeight: 700 }}>
                {signedIn ? "Open your feed" : "Start in 4 taps"}
              </Link>
              <Link href="/sign-in" className="ql-btn" style={{ border: "1px solid rgba(249,244,232,.35)", color: "#F9F4E8" }}>Try the demo</Link>
            </div>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="ql-ctaimg" src="/mascot.webp" alt="" aria-hidden="true" width={1000} height={750} />
          <div className="ql-stats">
            <div className="fl" style={{ background: "#F9F4E8", color: "#12211A" }}><small style={{ color: "#5B6B63" }}>Live listings each sweep</small><b>100+</b></div>
            <div className="fl" style={{ background: "#F3C98B", color: "#4A2A00", animationDelay: "-2s" }}><small>Invented eligibility claims</small><b>0</b></div>
            <div className="fl" style={{ background: "rgba(249,244,232,.12)", border: "1px solid rgba(249,244,232,.25)", animationDelay: "-4s" }}><small style={{ color: "#CFE3D8" }}>Languages</small><b>4</b></div>
          </div>
        </div>
      </section>

      <footer className="ql-foot">
        <div className="ql-wrap">
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="ql-mark ur" style={{ width: 28, height: 28, borderRadius: 9, fontSize: 11 }}>قدم</span>
            Qadam · Built with Google Gemini · Made in Pakistan
          </span>
          <span style={{ display: "flex", gap: 18 }}>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/health">Status</Link>
          </span>
        </div>
      </footer>
    </main>
  );
}
