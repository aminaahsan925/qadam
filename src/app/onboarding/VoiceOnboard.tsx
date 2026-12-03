"use client";

import Progress from "@/app/Progress";
import { friendlyError } from "@/lib/friendly";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Profile } from "@/lib/types";
import { GREETING, LANGS, LANG_LABEL, isRtl, type Lang } from "@/lib/language";
import { Recorder, speak, stopSpeaking, fileToPart, prefetchSpeech } from "../voice";

type Mode = "talk" | "cv" | "type";
interface Bubble { role: "student" | "qadam"; text: string; pending?: boolean }

const ease = [0.22, 1, 0.36, 1] as const;
const MAX_SECONDS = 60;
/**
 * Turn-taking. Students pause to think (often in their second language), so a turn ends only
 * after a real pause, and only once they've actually said something. The speech threshold adapts
 * to the room: it's learned from the first half-second of background noise.
 */
const MIN_SPEECH_LEVEL = 0.1;
const END_OF_TURN_MS = 2400;
const MIN_SPEECH_MS = 700;
const NO_SPEECH_GIVE_UP_S = 12;

const START_COPY: Record<Lang, { title: string; sub: string; talk: [string, string]; cv: [string, string]; type: [string, string] }> = {
  en: { title: "Salam! I'm Qadam.", sub: "Your counsellor for scholarships, internships and hackathons. How would you like to start?", talk: ["Talk to me", "Speak in any language"], cv: ["Upload my CV", "PDF or a photo"], type: ["I'll type", "Write it out"] },
  roman: { title: "Assalam o alaikum! Main Qadam hoon.", sub: "Scholarships, internships aur hackathons ke liye aap ka counsellor. Kaise shuru karein?", talk: ["Bol kar batayein", "Urdu, Punjabi, English — jo marzi"], cv: ["CV upload karein", "PDF ya photo"], type: ["Likh kar batayein", "Type karein"] },
  ur: { title: "السلام علیکم! میں قدم ہوں۔", sub: "اسکالرشپس، انٹرنشپس اور ہیکاتھونز کے لیے آپ کا کونسلر۔ کیسے شروع کریں؟", talk: ["بول کر بتائیں", "اردو، پنجابی، انگریزی"], cv: ["سی وی اپ لوڈ کریں", "پی ڈی ایف یا تصویر"], type: ["لکھ کر بتائیں", "ٹائپ کریں"] },
  pa: { title: "السلام علیکم! میں قدم آں۔", sub: "سکالرشپاں، انٹرنشپاں تے ہیکاتھوناں لئی تہاڈا کونسلر۔ کیویں شروع کریے؟", talk: ["بول کے دسو", "پنجابی، اردو، انگریزی"], cv: ["سی وی اپلوڈ کرو", "پی ڈی ایف یا فوٹو"], type: ["لکھ کے دسو", "ٹائپ کرو"] },
};

const ROWS: { key: keyof Profile; label: string; show: (p: Partial<Profile>) => string | null }[] = [
  { key: "name", label: "Name", show: (p) => p.name ?? null },
  { key: "level", label: "Studying", show: (p) => (p.level || p.field ? [p.level && { bachelor: "Bachelor's", master: "Master's", phd: "PhD" }[p.level], p.field].filter(Boolean).join(" · ") : null) },
  { key: "cgpa", label: "CGPA", show: (p) => (p.cgpa !== undefined ? `${p.cgpa.toFixed(2)} / 4` : null) },
  { key: "gradYear", label: "Graduating", show: (p) => (p.gradYear ? String(p.gradYear) : null) },
  { key: "city", label: "City", show: (p) => p.city ?? null },
  { key: "skills", label: "Skills", show: (p) => (p.skills?.length ? p.skills.join(", ") : null) },
  { key: "achievements", label: "Proud of", show: (p) => p.achievements ?? null },
  { key: "goals", label: "Goal", show: (p) => p.goals ?? null },
  { key: "financialNeed", label: "Fees support", show: (p) => (p.financialNeed === undefined ? null : p.financialNeed ? "Needed — need-based aid unlocked" : "Not needed") },
];

export default function VoiceOnboard({ name }: { name: string }) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>("roman");
  const [mode, setMode] = useState<Mode | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [profile, setProfile] = useState<Partial<Profile>>(name ? { name } : {});
  const [missing, setMissing] = useState<string[]>(["level", "field", "cgpa", "gradYear", "city", "skills", "goals", "financialNeed"]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cvBusy, setCvBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState("");
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(24).fill(0.08));
  /** 1 while talking, counts down to 0 during a pause; at 0 the answer is sent. */
  const [pauseLeft, setPauseLeft] = useState(1);
  const [voiceOn, setVoiceOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<Recorder | null>(null);
  // Hands-free conversation: after Qadam speaks, listen again automatically.
  const [handsFree, setHandsFree] = useState(false);
  const live = useRef({ handsFree: false, done: false, voiceOn: false });
  live.current = { handsFree, done, voiceOn };
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [bubbles, done]);

  // Live waveform + auto-stop while recording.
  useEffect(() => {
    if (!recording) return;
    let raf = 0;
    const t0 = Date.now();
    let last = t0;
    let floor = 0;
    let spokenMs = 0;
    let lastLoud = t0;
    const tick = () => {
      const now = Date.now();
      const dt = now - last;
      last = now;
      const s = (now - t0) / 1000;
      setSeconds(s);
      const lv = recorder.current?.level() ?? 0;
      setLevels((cur) => [...cur.slice(1), Math.max(0.08, lv)]);
      if (now - t0 < 500) floor = Math.max(floor, lv); // background noise of the room
      const threshold = Math.min(0.5, Math.max(MIN_SPEECH_LEVEL, floor * 1.8 + 0.05));
      if (lv > threshold) {
        spokenMs += dt;
        lastLoud = now;
      }
      const heard = spokenMs >= MIN_SPEECH_MS;
      setPauseLeft(heard ? Math.max(0, 1 - (now - lastLoud) / END_OF_TURN_MS) : 1);
      if (s >= MAX_SECONDS || (heard && now - lastLoud > END_OF_TURN_MS)) void stopAndSend();
      else if (!heard && s > NO_SPEECH_GIVE_UP_S) giveUpListening();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  useEffect(() => () => { recorder.current?.cancel(); stopSpeaking(); }, []);

  // Prepare the greeting's voice while the student is still choosing.
  useEffect(() => {
    if (!mode) prefetchSpeech(GREETING[lang], lang);
  }, [lang, mode]);

  /** Speak a reply, then (in hands-free mode) start listening for the answer. */
  async function say(text: string, l: Lang) {
    if (live.current.voiceOn) await speak(text, l, setSpeaking);
    const { handsFree: hf, done: finished } = live.current;
    if (hf && !finished && !recorder.current) void startListening();
  }

  async function startListening() {
    stopSpeaking();
    setError(null);
    try {
      recorder.current = new Recorder();
      await recorder.current.start();
      setRecording(true);
    } catch {
      recorder.current = null;
      setHandsFree(false);
      setError("I can't reach your microphone. Allow mic access, or type instead.");
    }
  }

  function giveUpListening() {
    recorder.current?.cancel();
    recorder.current = null;
    setRecording(false);
    setHandsFree(false);
    setError("I didn't hear anything — tap the mic when you're ready to talk.");
  }

  function begin(m: Mode) {
    setMode(m);
    // Voice is off unless the student chose to talk; typing never waits on audio.
    setVoiceOn(m === "talk");
    live.current.voiceOn = m === "talk";
    setHandsFree(m === "talk");
    live.current.handsFree = m === "talk";
    const hello = GREETING[lang];
    setBubbles([{ role: "qadam", text: hello }]);
    void say(hello, lang);
    if (m === "cv") setTimeout(() => fileRef.current?.click(), 150);
  }

  async function send(payload: { text?: string; audio?: { format: "wav"; data: string }; cv?: { mimeType: string; data: string } }, studentText: string) {
    setError(null);
    setBusy(true);
    setCvBusy(Boolean(payload.cv));
    const history = bubbles.filter((b) => !b.pending).map((b) => ({ role: b.role, text: b.text }));
    setBubbles((cur) => [...cur, { role: "student", text: studentText, pending: Boolean(payload.audio) }, { role: "qadam", text: "", pending: true }]);
    try {
      const call = () => fetch("/api/onboard", {
        signal: AbortSignal.timeout(60_000),
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ history, profile, language: lang, ...payload }),
      });
      // One quiet retry: a busy or garbled AI answer usually works the second time.
      let res = await call().catch(() => null);
      if (!res || res.status >= 500) res = await call();
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Something went wrong.");
      const nextLang: Lang = j.language ?? lang;
      setLang(nextLang);
      setProfile(j.profile);
      setMissing(j.missing ?? []);
      setDone(Boolean(j.done));
      setBubbles((cur) => {
        const out = cur.slice(0, -2);
        out.push({ role: "student", text: payload.audio ? j.transcript || "(voice message)" : studentText });
        out.push({ role: "qadam", text: j.reply });
        return out;
      });
      live.current.done = Boolean(j.done);
      void say(j.reply, nextLang);
    } catch (e) {
      setBubbles((cur) => cur.slice(0, -2).concat(payload.audio ? [] : [{ role: "student", text: studentText }]));
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  /** Tap: stop & send while listening; otherwise interrupt Qadam and start talking (hands-free from then on). */
  async function toggleMic() {
    if (busy) return;
    if (recording) return stopAndSend();
    setHandsFree(true);
    live.current.handsFree = true;
    await startListening();
  }

  async function stopAndSend() {
    const rec = recorder.current;
    if (!rec) return;
    recorder.current = null;
    setRecording(false);
    try {
      const { data, seconds: secs } = await rec.stop();
      if (secs < 0.6) return void startListening();
      await send({ audio: { format: "wav", data } }, "…");
    } catch {
      setError("I couldn't process that recording. Please try again or type.");
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 8_000_000) return setError("That file is too big. Try a PDF under 3 MB or a photo.");
    stopSpeaking();
    const part = await fileToPart(file);
    if (part.data.length > 4_000_000) return setError("That file is too big. Try a PDF under 3 MB.");
    await send({ cv: part }, `CV · ${file.name}`);
  }

  async function finish() {
    setSaving(true);
    const full = {
      ...profile,
      country: profile.country ?? "Pakistan",
      languages: ["English", "Urdu", ...(lang === "pa" ? ["Punjabi"] : [])],
      experienceYears: profile.experienceYears ?? 0,
      financialNeed: profile.financialNeed ?? false,
      achievements: profile.achievements ?? "",
      goals: profile.goals ?? "",
      skills: (profile.skills ?? []).join(","),
      language: lang,
    };
    const res = await fetch("/api/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(full) });
    if (res.ok) {
      stopSpeaking();
      router.push("/feed");
    } else {
      const j = await res.json().catch(() => ({}));
      setError((j.errors ?? [j.error ?? "Couldn't save."]).join(". "));
      setSaving(false);
    }
  }

  async function useSample() {
    setSaving(true);
    const res = await fetch("/api/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "sample" }) });
    if (res.ok) router.push("/feed");
    else setSaving(false);
  }

  const filled = ROWS.filter((r) => r.show(profile)).length;
  const canSaveEarly = Boolean(profile.name && profile.level && profile.cgpa !== undefined && profile.gradYear);
  const copy = START_COPY[lang];

  return (
    <main className="vo">
      <header className="vo-head">
        <span className="brand-mark"><span className="ur">قدم</span></span>
        <div className="vo-head-text">
          <div className="brand-name">Qadam</div>
          <div className="brand-tag">Let&apos;s get to know you</div>
        </div>
        <div className="vo-progress" aria-label={`${filled} of ${ROWS.length} details`}><motion.div animate={{ width: `${(filled / ROWS.length) * 100}%` }} transition={{ duration: 0.5, ease }} /></div>
        <button className={`vo-voice${voiceOn ? " on" : ""}`} onClick={() => { if (voiceOn) { stopSpeaking(); setSpeaking(false); } setVoiceOn(!voiceOn); }} aria-pressed={voiceOn} title={voiceOn ? "Mute Qadam's voice" : "Turn Qadam's voice on"}>
          <SpeakerIcon muted={!voiceOn} /> {voiceOn ? "Voice on" : "Voice off"}
        </button>
      </header>

      <AnimatePresence mode="wait">
        {!mode ? (
          <motion.section key="start" className="vo-start" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.45, ease }}>
            <div className="vo-langs" role="radiogroup" aria-label="Language">
              {LANGS.map((l) => (
                <button key={l} role="radio" aria-checked={lang === l} className={`chip${lang === l ? " active" : ""}`} onClick={() => setLang(l)}>
                  <span className={isRtl(LANG_LABEL[l]) ? "ur-text" : ""}>{LANG_LABEL[l]}</span>
                </button>
              ))}
            </div>
            <motion.h1 key={`t-${lang}`} dir="auto" className={`vo-title${isRtl(copy.title) ? " ur-text" : ""}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>{copy.title}</motion.h1>
            <p dir="auto" className={`vo-sub${isRtl(copy.sub) ? " ur-text" : ""}`}>{copy.sub}</p>
            <div className="vo-options">
              {(["talk", "cv", "type"] as Mode[]).map((m, i) => (
                <motion.button key={m} className={`vo-option${m === "talk" ? " primary" : ""}`} onClick={() => begin(m)}
                  initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 * i + 0.1, duration: 0.4, ease }} whileHover={{ y: -3 }}>
                  <span className="vo-option-icon">{m === "talk" ? <MicIcon /> : m === "cv" ? <DocIcon /> : <KeyIcon />}</span>
                  <span dir="auto" className={`vo-option-title${isRtl(copy[m][0]) ? " ur-text" : ""}`}>{copy[m][0]}</span>
                  <span dir="auto" className={`vo-option-sub${isRtl(copy[m][1]) ? " ur-text" : ""}`}>{copy[m][1]}</span>
                </motion.button>
              ))}
            </div>
            <button type="button" className="btn ghost onboard-skip" onClick={useSample} disabled={saving}>Skip for now — explore with a sample profile</button>
          </motion.section>
        ) : (
          <motion.section key="chat" className="vo-body" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3 }}>
            <div className="vo-convo">
              <div className="vo-chat" ref={scrollRef}>
                <AnimatePresence initial={false}>
                  {bubbles.map((b, i) => (
                    <motion.div key={i} dir="auto" className={`bubble ${b.role === "qadam" ? "assistant" : "user"}${isRtl(b.text) ? " ur-text" : ""}${b.pending ? " pending" : ""}`}
                      initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.25, ease }}>
                      {b.pending ? (b.role === "qadam" ? <Progress steps={cvBusy ? ["Reading your CV…", "Finding your degree, CGPA and skills…", "Filling your profile…"] : ["Thinking…", "Updating your profile…"]} every={4000} /> : <Dots />) : b.text}
                      {b.role === "qadam" && !b.pending && (
                        <button className="vo-replay" onClick={() => speak(b.text, lang, setSpeaking)} aria-label="Play this message"><SpeakerIcon /></button>
                      )}
                    </motion.div>
                  ))}
                </AnimatePresence>
                {done && (
                  <motion.div className="vo-done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }}>
                    <div className="vo-done-title">Your profile is ready.</div>
                    <p>Qadam will now match you against live scholarships, internships and hackathons.</p>
                    <button className="btn primary" onClick={finish} disabled={saving}>{saving ? "Saving…" : "Find my opportunities →"}</button>
                  </motion.div>
                )}
              </div>

              {error && <div className="banner danger vo-error" role="alert">{error}</div>}

              {!done && (handsFree || recording || busy || speaking) && (
                <div className={`vo-status ${recording ? "listening" : busy ? "thinking" : speaking ? "speaking" : "idle"}`} aria-live="polite">
                  <span className="vo-status-dot" />
                  {recording ? "Listening… take your time. Tap Done ✓ when you've finished" : busy ? "Qadam is thinking…" : speaking ? "Qadam is speaking — tap the mic to interrupt" : "Tap the mic to talk"}
                </div>
              )}

              <div className="vo-input">
                <motion.button className={`vo-mic${recording ? " rec" : ""}`} onClick={toggleMic} disabled={busy} aria-label={recording ? "Stop and send" : "Start talking"} whileTap={{ scale: 0.94 }}>
                  {recording ? <StopIcon /> : <MicIcon />}
                  {recording && <span className="vo-ring" />}
                </motion.button>
                {recording ? (
                  <div className="vo-wave" aria-live="polite">
                    {levels.map((l, i) => <span key={i} style={{ transform: `scaleY(${l})` }} />)}
                    <span className="vo-time">{pauseLeft < 0.98 ? "sending when you stay quiet…" : `${Math.floor(seconds)}s · take your time`}</span>
                    {pauseLeft < 0.98 && <span className="vo-pause" style={{ transform: `scaleX(${pauseLeft})` }} aria-hidden />}
                    <button type="button" className="btn primary sm vo-done-btn" onClick={() => void stopAndSend()}>Done ✓</button>
                  </div>
                ) : (
                  <form className="vo-form" onSubmit={(e) => { e.preventDefault(); const t = draft.trim(); if (t && !busy) { setDraft(""); void send({ text: t }, t); } }}>
                    <input dir="auto" value={draft} onChange={(e) => { if (speaking) { stopSpeaking(); setSpeaking(false); } setDraft(e.target.value); }} placeholder="Type in any language — Urdu, Roman, Punjabi, English" />
                    <button type="button" className="vo-attach" onClick={() => fileRef.current?.click()} disabled={busy} title="Upload CV"><DocIcon /></button>
                    <button className="btn primary" disabled={busy || !draft.trim()}>Send</button>
                  </form>
                )}
                <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
              {!done && canSaveEarly && (
                <button className="btn ghost vo-early" onClick={finish} disabled={saving || busy}>Save what we have and continue →</button>
              )}
            </div>

            <aside className="vo-card" aria-label="Your profile">
              <div className="vo-card-head"><span>Your profile</span><span className="muted">{filled}/{ROWS.length}</span></div>
              {ROWS.map((r) => {
                const v = r.show(profile);
                return (
                  <div key={r.key} className={`vo-row${v ? " filled" : ""}`}>
                    <span className="vo-row-mark">{v ? "✓" : ""}</span>
                    <span className="vo-row-label">{r.label}</span>
                    {/* Remount on change for a fade-in; no exit animation, so rapid updates never leave a stale value. */}
                    <motion.span key={v ?? "empty"} dir="auto" className="vo-row-value" initial={{ opacity: 0, x: 6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3 }}>
                      {v ?? "—"}
                    </motion.span>
                  </div>
                );
              })}
              {missing.length > 0 && !done && <div className="vo-card-foot">Qadam will ask about the rest.</div>}
            </aside>
          </motion.section>
        )}
      </AnimatePresence>
    </main>
  );
}

function Dots() {
  return <span className="typing"><span /><span /><span /></span>;
}
function MicIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" /></svg>;
}
function StopIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" /></svg>;
}
function DocIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" strokeLinecap="round" /></svg>;
}
function KeyIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" strokeLinecap="round" /></svg>;
}
export function SpeakerIcon({ muted = false }: { muted?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M4 9v6h4l5 4V5L8 9z" strokeLinejoin="round" />
      {muted ? <path d="M17 9l4 6M21 9l-4 6" strokeLinecap="round" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />}
    </svg>
  );
}
