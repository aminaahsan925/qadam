"use client";

import Progress from "@/app/Progress";
import { friendlyError } from "@/lib/friendly";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { LANGS, LANG_LABEL, isRtl, type Lang } from "@/lib/language";
import { fileToPart, speak, stopSpeaking } from "../voice";

interface Verdict {
  isOpportunity: boolean;
  reason?: string;
  reply: string;
  language: Lang;
  shares?: number;
  shareStatus?: "pending" | "approved" | "rejected" | "hidden";
  opportunity?: {
    id: string; title: string; org: string; type: string; deadline: string | null; amount: string; hostCountry?: string;
    documents: string[]; applyUrl: string; levels: string[]; regions?: string[]; countries: string[];
    risk?: { level: "low" | "medium" | "high"; flags: string[] };
  };
  match?: { eligible: boolean; confirmed?: boolean; score: number; reasons: string[]; blockers: string[]; daysLeft: number | null };
  postText?: string;
}

const ease = [0.22, 1, 0.36, 1] as const;
const YES: Record<Lang, string> = { en: "You can apply", roman: "Aap apply kar sakte hain", ur: "آپ اپلائی کر سکتے ہیں", pa: "تسیں اپلائی کر سکدے او" };
const MAYBE: Record<Lang, string> = { en: "Maybe — check who can apply", roman: "Shayad — eligibility check karein", ur: "شاید — اہلیت چیک کریں", pa: "شاید — اہلیت ویکھو" };
const HOLD: Record<Lang, string> = { en: "You'd qualify, but don't apply yet: it isn't verified", roman: "Aap eligible hain, lekin abhi apply na karein: yeh verify nahi hua", ur: "آپ اہل ہیں، لیکن ابھی اپلائی نہ کریں: اس کی تصدیق نہیں ہوئی", pa: "تسیں اہل او، پر اجے اپلائی نہ کرو: ایہ پکا نئیں ہویا" };
const SCAM: Record<Lang, string> = { en: "Don't apply: this looks like a scam", roman: "Apply na karein: yeh fraud lagta hai", ur: "اپلائی نہ کریں: یہ فراڈ لگتا ہے", pa: "اپلائی نہ کرو: ایہ فراڈ لگدا اے" };
const CHECKING: Record<Lang, string> = { en: "You'd qualify. Checking it's real…", roman: "Aap eligible hain. Check kar raha hoon ke asli hai…", ur: "آپ اہل ہیں۔ تصدیق ہو رہی ہے کہ یہ اصلی ہے…", pa: "تسیں اہل او۔ ویکھ رہیا ہاں کہ اصلی اے…" };
const NO: Record<Lang, string> = { en: "Not for you yet", roman: "Abhi aap ke liye nahi", ur: "ابھی آپ کے لیے نہیں", pa: "اجے تہاڈے لئی نئیں" };
interface TrustStep { id: string; label: string; status: "done" | "skipped" | "failed"; detail?: string }
interface TrustCheck { verdict: "verified" | "likely_real" | "unverified" | "suspicious" | "fake"; score: number; summary: string; signals: { kind: "good" | "bad" | "info"; text: string }[]; officialUrl?: string; officialDeadline?: string; sources: { title: string; url: string }[]; closed: boolean }
const TRUST_LABEL: Record<TrustCheck["verdict"], string> = { verified: "Verified: looks genuine", likely_real: "Probably genuine", unverified: "Couldn't confirm it", suspicious: "Warning signs found", fake: "Likely a scam" };
const LEVEL: Record<string, string> = { bachelor: "Bachelor's", master: "Master's", phd: "PhD" };

export default function CheckPost({ initialLang }: { initialLang: Lang }) {
  const [lang, setLang] = useState<Lang>(initialLang);
  // A post pasted into the landing page's ask bar arrives as ?text=…
  const [text, setText] = useState("");
  useEffect(() => {
    const pasted = new URLSearchParams(window.location.search).get("text");
    if (pasted) setText(pasted.slice(0, 2000));
  }, []);
  const [image, setImage] = useState<{ mimeType: string; data: string; preview: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Verdict | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const auto = useRef(false);

  const takeFile = useCallback(async (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Use a screenshot or photo of the post (PNG or JPG).");
    setError(null);
    const part = await fileToPart(file);
    setImage({ ...part, preview: `data:${part.mimeType};base64,${part.data}`, name: file.name || "screenshot" });
  }, []);

  const [trust, setTrust] = useState<{ steps: TrustStep[]; check: TrustCheck | null; error?: string } | null>(null);
  const factCheck = useCallback(async (v: Verdict) => {
    // A post Gemini already called a scam still gets the full, visible investigation.
    const o = v.opportunity ?? { id: undefined, title: (v.postText ?? "").replace(/\s+/g, " ").trim().slice(0, 120), org: "", applyUrl: (v.postText ?? "").match(/https?:\/\/\S+/)?.[0] ?? "", deadline: null, amount: "" };
    if (!o.title) return;
    setTrust({ steps: [], check: null });
    try {
      const res = await fetch("/api/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: o.id, title: o.title, org: o.org, applyUrl: o.applyUrl, deadline: o.deadline, amount: o.amount, postText: v.postText }) });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? "Fact-check unavailable");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.type === "step") setTrust((t) => ({ steps: [...(t?.steps ?? []), ev], check: t?.check ?? null }));
          else if (ev.type === "result") setTrust((t) => ({ steps: t?.steps ?? [], check: ev.check }));
          else if (ev.type === "error") setTrust((t) => ({ steps: t?.steps ?? [], check: null, error: ev.message }));
        }
      }
    } catch (e) {
      setTrust((t) => ({ steps: t?.steps ?? [], check: null, error: friendlyError(e) }));
    }
  }, []);

  const submit = useCallback(async (override?: { text?: string; image?: { mimeType: string; data: string } | null }) => {
    const t = (override?.text ?? text).trim();
    const img = override && "image" in override ? override.image : image;
    if (!t && !img) return setError("Add a screenshot, a link, or the post's text.");
    setBusy(true);
    setError(null);
    setResult(null);
    setTrust(null);
    stopSpeaking();
    try {
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: t, image: img ? { mimeType: img.mimeType, data: img.data } : undefined }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't check that post.");
      setResult(j);
      if ((j.isOpportunity && j.opportunity) || (!j.isOpportunity && j.postText && /scam|fraud|fake|suspicious|fee|dhok|فراڈ|جعلی|دھوک/i.test(`${j.reason ?? ""} ${j.reply}`))) void factCheck(j);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }, [text, image, lang]);

  // Posts arriving from the phone's share sheet (via sw.js) or a ?text= link.
  useEffect(() => {
    if (auto.current) return;
    auto.current = true;
    const params = new URLSearchParams(window.location.search);
    (async () => {
      if (params.get("shared") === "1" && "caches" in window) {
        const cache = await caches.open("qadam-share");
        const t = await (await cache.match("/shared/text"))?.text();
        const f = await cache.match("/shared/file");
        let img: { mimeType: string; data: string } | null = null;
        if (f) {
          const blob = await f.blob();
          const part = await fileToPart(new File([blob], "shared", { type: blob.type || "image/jpeg" }));
          img = part;
          setImage({ ...part, preview: `data:${part.mimeType};base64,${part.data}`, name: "Shared screenshot" });
        }
        await cache.delete("/shared/text");
        await cache.delete("/shared/file");
        if (t) setText(t);
        if (t || img) void submit({ text: t ?? "", image: img });
      } else if (params.get("text")) {
        const t = params.get("text")!;
        setText(t);
        void submit({ text: t, image: null });
      }
      window.history.replaceState({}, "", "/check");
    })();
  }, [submit]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) {
        e.preventDefault();
        void takeFile(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("paste", onPaste);
      stopSpeaking();
    };
  }, [takeFile]);

  const o = result?.opportunity;
  const m = result?.match;
  const rlang = result?.language ?? lang;
  const trustSafe = Boolean(trust?.check && ["verified", "likely_real"].includes(trust.check.verdict));
  const trustScam = Boolean(trust?.check && ["suspicious", "fake"].includes(trust.check.verdict));
  // no: doesn't qualify · scam: the fact-checker or the scam rules flagged it · maybe: the post doesn't
  // say who can apply · yes: qualifies and verified · hold: qualifies, verification pending or inconclusive.
  const verdict: "yes" | "maybe" | "no" | "scam" | "hold" = !m?.eligible
    ? "no"
    : trustScam || o?.risk?.level === "high"
    ? "scam"
    : m.confirmed === false
    ? "maybe"
    : trustSafe
    ? "yes"
    : "hold";
  const verdictLabel = { no: NO, scam: SCAM, maybe: MAYBE, yes: YES, hold: trust?.check || trust?.error ? HOLD : CHECKING }[verdict][rlang];
  const tone = verdict === "yes" ? "yes" : verdict === "maybe" || verdict === "hold" ? "maybe" : "no";
  const trustPanel = trust && (
    <motion.div className={`check-trust ${trust.check?.verdict ?? "pending"}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                    <div className="check-trust-head">
                      <span className="check-trust-kicker">Is it real? Qadam is fact-checking</span>
                      {trust.check && <b>{TRUST_LABEL[trust.check.verdict]} · {trust.check.score}/100</b>}
                    </div>
                    <ol className="check-trust-steps">
                      {trust.steps.map((s) => <li key={s.id} className={s.status}><span>{s.status === "done" ? "✓" : s.status === "failed" ? "!" : "–"}</span>{s.label}{s.detail && <small>{s.detail}</small>}</li>)}
                      {!trust.check && !trust.error && <li className="running"><span className="agent-spin" />Investigating…</li>}
                    </ol>
                    {trust.check && (
                      <>
                        <p dir="auto" className={`check-trust-summary${isRtl(trust.check.summary) ? " ur-text" : ""}`}>{trust.check.summary}</p>
                        <ul className="trust-signals">{trust.check.signals.map((s, i) => <li key={i} className={s.kind}>{s.text}</li>)}</ul>
                        {!!trust.check.sources.length && <div className="trust-sources">Google sources: {trust.check.sources.slice(0, 4).map((s, i) => <a key={i} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}</div>}
                      </>
                    )}
                    {trust.error && <p className="small muted">{trust.error}</p>}
                  </motion.div>
  );

  return (
    <main className="wrap check-page">
      <Link className="back" href="/feed">← Back to the feed</Link>
      <div className="kicker" style={{ marginTop: 16 }}>Check a post</div>
      <h1 className="display check-title">Saw it on Instagram? <em>Ask Qadam.</em></h1>
      <p className="lead-copy check-lead">Drop a screenshot from Instagram, LinkedIn, WhatsApp or Facebook — or paste the link or text. Qadam reads it, checks it against your profile, and tells you in your language.</p>

      <div className="check-langs">
        {LANGS.map((l) => (
          <button key={l} className={`chip${lang === l ? " active" : ""}`} onClick={() => setLang(l)}>
            <span className={isRtl(LANG_LABEL[l]) ? "ur-text" : ""}>{LANG_LABEL[l]}</span>
          </button>
        ))}
      </div>

      <section className="check-input">
        <div
          className={`check-drop${drag ? " drag" : ""}${image ? " has" : ""}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void takeFile(e.dataTransfer.files[0]); }}
          role="button"
          tabIndex={0}
          aria-label="Add a screenshot"
        >
          {image ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image.preview} alt="Post screenshot" />
              <button className="check-clear" onClick={(e) => { e.stopPropagation(); setImage(null); }} aria-label="Remove screenshot">✕</button>
            </>
          ) : (
            <div className="check-drop-empty">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-8 8" /></svg>
              <b>Drop a screenshot</b>
              <span>or tap to choose · paste with Ctrl/⌘ V</span>
            </div>
          )}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { void takeFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <div className="check-text">
          <textarea dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder="…or paste the post's text or link here (any language)" rows={7} />
          <button className="btn primary check-go" onClick={() => void submit()} disabled={busy || (!text.trim() && !image)}>
            {busy ? "Reading the post…" : "Check it →"}
          </button>
        </div>
      </section>

      {error && <div className="banner danger" role="alert" style={{ marginTop: 16 }}>{error}</div>}

      <AnimatePresence>
        {busy && (
          <motion.div className="check-reading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <Progress steps={["Reading the post…", "Pulling out the deadline, funding and who can apply…", "Checking eligibility against your profile…", "Almost done…"]} />
          </motion.div>
        )}
        {result && (
          <motion.section key={o?.id ?? "no"} className={`check-result ${tone}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
            {!result.isOpportunity ? (
              <>
                <div className="check-verdict"><span className="check-mark no">—</span><div><div className="check-verdict-label">Not an opportunity</div></div></div>
                <p dir="auto" className="check-reply">{result.reply}</p>
                {trustPanel}
              </>
            ) : (
              <>
                <div className="check-verdict">
                  <motion.span className={`check-mark ${tone}`} initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 260, damping: 16 }}>
                    {verdict === "yes" ? "✓" : verdict === "maybe" ? "?" : verdict === "hold" ? (trust?.check ? "!" : "…") : "✕"}
                  </motion.span>
                  <div>
                    <div dir="auto" className={`check-verdict-label${isRtl(verdictLabel) ? " ur-text" : ""}`}>{verdictLabel}</div>
                    <div className="check-verdict-title">{o?.title} <span className="muted">· {o?.org}</span></div>
                  </div>
                  {verdict === "yes" && m && <div className="check-score num">{m.score}<sup>/100</sup></div>}
                </div>

                {o?.risk && o.risk.level !== "low" && (
                  <div className={`banner ${o.risk.level === "high" ? "danger" : "warn"} risk-banner`} role="alert">
                    <b>{o.risk.level === "high" ? "This looks like a scam." : "Check this before you trust it."}</b>
                    <ul>{o.risk.flags.map((f) => <li key={f}>{f}</li>)}</ul>
                    Never pay to apply. Only apply on the organisation&apos;s official website.
                  </div>
                )}

                {trustPanel}

                <div className="check-reply-row">
                  <p dir="auto" className={`check-reply${isRtl(result.reply) ? " ur-text" : ""}`}>{result.reply}</p>
                  <button className="btn sm" onClick={() => (speaking ? stopSpeaking() : speak(result.reply, rlang, setSpeaking))}>{speaking ? "■ Stop" : "▶ Listen"}</button>
                </div>

                <div className="check-facts">
                  <Fact label="Deadline" value={o?.deadline ? `${o.deadline}${m?.daysLeft !== null && m?.daysLeft !== undefined ? ` · ${m.daysLeft} days left` : ""}` : "Not stated — check the post"} />
                  <Fact label="Funding" value={o?.amount ?? "—"} />
                  <Fact label="Where" value={o?.hostCountry ?? "—"} />
                  <Fact label="Who can apply" value={[o?.levels.map((l) => LEVEL[l] ?? l).join(" / "), o?.regions?.length ? `${o.regions.join(", ")} domicile` : "", o?.countries.length && o.countries.length < 6 ? o.countries.join(", ") : ""].filter(Boolean).join(" · ") || "Open — any level"} />
                </div>

                {m && !m.eligible && m.blockers.length > 0 && (
                  <ul className="check-blockers">{m.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
                )}
                {verdict === "maybe" && o?.risk?.level !== "high" && (
                  <ul className="check-blockers maybe"><li>The post doesn&apos;t say who can apply. Open the official page and read the eligibility section before you prepare anything.</li></ul>
                )}
                {verdict === "yes" && o && (
                  <div className="check-docs"><b>You&apos;ll need</b>{o.documents.map((d) => <span key={d} className="tag">{d}</span>)}</div>
                )}

                <div className="check-actions">
                  {verdict === "yes" && o && <Link className="btn primary" href={`/opportunity/${o.id}#prepare`}>Prepare me fully →</Link>}
                  {o?.applyUrl && <a className="btn" href={o.applyUrl} target="_blank" rel="noreferrer">Open official page</a>}
                  <button className="btn ghost" onClick={() => { setResult(null); setTrust(null); setImage(null); setText(""); stopSpeaking(); }}>Check another</button>
                </div>
                {!!result.shares && (
                  <div className="check-foot">
                    {result.shareStatus === "approved"
                      ? <>On the community feed — {result.shares === 1 ? "you're the first student to share this" : `${result.shares} students shared this`}. Others it fits see it too.</>
                      : <>Sent for review{result.shares > 1 ? ` (${result.shares} students shared this)` : ""}. Once a moderator checks it, other students it fits will see it.</>}
                  </div>
                )}
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="check-fact">
      <div className="label">{label}</div>
      <div dir="auto" className="value">{value}</div>
    </div>
  );
}
