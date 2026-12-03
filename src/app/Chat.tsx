"use client";
import { friendlyError } from "@/lib/friendly";
import BottomNav from "./BottomNav";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { detectLang, isRtl } from "@/lib/language";
import { Recorder, speak, stopSpeaking, fileToPart } from "./voice";

/** Events streamed by /api/agent (see src/lib/agent/tools.ts). */
interface Step { id: string; tool: string; label: string; status: "running" | "done" | "failed"; detail?: string }
interface OppCard { id: string; title: string; org: string; type: string; score: number; eligible: boolean; deadline: string | null; daysLeft: number | null; amount: string }
interface TrustCheck { verdict: "verified" | "likely_real" | "unverified" | "suspicious" | "fake"; score: number; summary: string; signals: { kind: string; text: string }[]; officialUrl?: string; sources: { title: string; url: string }[]; closed: boolean }
type Card =
  | { kind: "opportunities"; items: OppCard[] }
  | { kind: "trust"; title: string; check: TrustCheck }
  | { kind: "plan"; id: string; title: string; headline: string; steps: { title: string; due: string }[] };
interface Msg { role: "user" | "assistant"; content: string; steps?: Step[]; cards?: Card[]; attachment?: string; meta?: string }

const SUGGESTIONS = [
  "Germany mein fully funded masters dhoondo aur best wale ka plan bana do",
  "Is this real? “Global Excellence Scholarship 2027 — 100% selection guaranteed. Pay Rs 3,000 processing fee via JazzCash, WhatsApp 0301-2345678”",
  "Find a hackathon I can win and prepare me for it",
  "Which deadlines close this month? Help me not miss them",
];

const VERDICT: Record<TrustCheck["verdict"], { label: string; icon: string }> = {
  verified: { label: "Verified real", icon: "✓" },
  likely_real: { label: "Probably real", icon: "✓" },
  unverified: { label: "Couldn't confirm", icon: "?" },
  suspicious: { label: "Suspicious", icon: "!" },
  fake: { label: "Likely a scam", icon: "✕" },
};

const easeOut = [0.22, 1, 0.36, 1] as const;

/** Bold and bullet lists, the only markdown the agent is asked to use. */
function Rich({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>));
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) blocks.push(<ul key={`l${blocks.length}`}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const line of text.split("\n")) {
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) list.push(m[1]);
    else {
      flush();
      if (line.trim()) blocks.push(<p key={`p${blocks.length}`}>{inline(line)}</p>);
    }
  }
  flush();
  return <div className="agent-text">{blocks}</div>;
}

export default function Chat() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: "assistant", content: "Salam! I'm Qadam, your opportunity agent. Tell me your goal and I'll do the work: search, fact-check posts, check eligibility, make your plan and set reminders. Urdu, Punjabi, Roman Urdu or English." },
  ]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const recorder = useRef<Recorder | null>(null);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);

  // Other pages can hand the agent a task: window.dispatchEvent(new CustomEvent("qadam:ask", { detail: "…" }))
  useEffect(() => {
    const onAsk = (e: Event) => {
      setOpen(true);
      const text = (e as CustomEvent<string>).detail;
      if (text) setTimeout(() => void send(text), 50);
    };
    window.addEventListener("qadam:ask", onAsk);
    return () => window.removeEventListener("qadam:ask", onAsk);
  });

  async function toggleMic() {
    if (recording) {
      const rec = recorder.current;
      recorder.current = null;
      setRecording(false);
      if (!rec) return;
      setTranscribing(true);
      try {
        const { data } = await rec.stop();
        const res = await fetch("/api/voice/transcribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ audio: { data } }) });
        const j = await res.json();
        if (res.ok && j.text) await send(j.text, true);
      } catch {}
      setTranscribing(false);
      return;
    }
    stopSpeaking();
    try {
      recorder.current = new Recorder();
      await recorder.current.start();
      setRecording(true);
    } catch {
      recorder.current = null;
    }
  }

  function listen(i: number, text: string) {
    if (speakingIdx === i) {
      stopSpeaking();
      setSpeakingIdx(null);
      return;
    }
    setSpeakingIdx(i);
    void speak(text.replace(/\*\*/g, ""), detectLang(text), (on) => !on && setSpeakingIdx((cur) => (cur === i ? null : cur)));
  }

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, sending, open]);

  const patchLast = (fn: (m: Msg) => Msg) => setMsgs((cur) => cur.map((m, i, arr) => (i === arr.length - 1 ? fn(m) : m)));

  async function send(text: string, spoken = false) {
    const clean = text.trim();
    if ((!clean && !file) || sending) return;
    const attach = file;
    const userMsg: Msg = { role: "user", content: clean || (attach ? "Check this for me" : ""), attachment: attach?.name };
    const history = [...msgs.filter((m) => m.content), userMsg].map((m) => ({ role: m.role, content: m.content }));
    setMsgs((cur) => [...cur, userMsg, { role: "assistant", content: "", steps: [], cards: [] }]);
    setDraft("");
    setFile(null);
    setSending(true);
    const t0 = Date.now();
    try {
      const attachment = attach ? { ...(await fileToPart(attach)), name: attach.name } : undefined;
      const res = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: history.slice(1), attachment }) });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        patchLast((m) => ({ ...m, content: body.error ?? "Qadam is unavailable right now." }));
        setSending(false);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let reply = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          let ev: { type: string } & Record<string, unknown>;
          try {
            ev = JSON.parse(line);
          } catch {
            continue;
          }
          if (ev.type === "step") {
            const s = ev as unknown as Step;
            patchLast((m) => {
              const steps = [...(m.steps ?? [])];
              const at = steps.findIndex((x) => x.id === s.id);
              if (at >= 0) steps[at] = s;
              else steps.push(s);
              return { ...m, steps };
            });
          } else if (ev.type === "card") {
            patchLast((m) => ({ ...m, cards: [...(m.cards ?? []), ev as unknown as Card] }));
          } else if (ev.type === "reply") {
            reply = String(ev.text ?? "");
            patchLast((m) => ({ ...m, content: reply }));
          } else if (ev.type === "done") {
            const n = Number(ev.steps ?? 0);
            patchLast((m) => ({ ...m, meta: `${n ? `${n} action${n === 1 ? "" : "s"} · ` : ""}${((Date.now() - t0) / 1000).toFixed(1)} s${ev.model && ev.model !== "offline" ? ` · ${ev.model}` : ""}` }));
          } else if (ev.type === "error") {
            patchLast((m) => ({ ...m, content: m.content || friendlyError(String(ev.message)) }));
          }
        }
      }
      if (spoken && reply) {
        setSpeakingIdx(-1);
        void speak(reply.replace(/\*\*/g, ""), detectLang(reply), (on) => !on && setSpeakingIdx(null));
      }
    } catch (e) {
      patchLast((m) => ({ ...m, content: m.content || friendlyError(e) }));
    }
    setSending(false);
  }

  return (
    <>
      <BottomNav />
      <motion.button
        className="chat-fab"
        onClick={() => setOpen(true)}
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: 0.6, duration: 0.4, ease: easeOut }}
        whileHover={{ y: -2 }}
        aria-label="Ask Qadam"
      >
        <span className="dot" />
        <span>Ask Qadam</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <>
            <motion.div className="sheet-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} transition={{ duration: 0.18 }} />
            <motion.aside
              className="chat-panel agent-panel"
              initial={{ x: 40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 40, opacity: 0 }}
              transition={{ duration: 0.28, ease: easeOut }}
              role="dialog"
              aria-label="Qadam agent"
            >
              <header className="chat-head">
                <div className="chat-brand">
                  <span className="brand-mark"><span className="ur">قدم</span></span>
                  <span>
                    <div className="chat-title">Qadam · Agent</div>
                    <div className="chat-sub"><span className="live" /> Gemini · 14 tools · acts for you</div>
                  </span>
                </div>
                <button className="sheet-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
              </header>
              <div className="chat-body" ref={scrollRef}>
                {msgs.map((m, i) => (
                  <motion.div key={i} className={`agent-msg ${m.role}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
                    {m.role === "assistant" && !!m.steps?.length && (
                      <ol className="agent-steps" aria-label="What Qadam did">
                        {m.steps.map((s) => (
                          <motion.li key={s.id} className={`agent-step ${s.status}${s.label.startsWith("   ") ? " sub" : ""}`} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.2 }}>
                            <span className="agent-step-icon">{s.status === "running" ? <span className="agent-spin" /> : s.status === "done" ? "✓" : "!"}</span>
                            <span className="agent-step-label">{s.label.trim()}</span>
                            {s.detail && <span className="agent-step-detail">{s.detail}</span>}
                          </motion.li>
                        ))}
                      </ol>
                    )}
                    {m.role === "assistant" && m.cards?.map((c, k) => <AgentCard key={k} card={c} />)}
                    {(m.content || m.role === "user" || !m.steps?.length) && (
                      <div dir="auto" className={`bubble ${m.role}${isRtl(m.content) ? " ur-text" : ""}`}>
                        {m.attachment && <div className="agent-attach">📎 {m.attachment}</div>}
                        {m.content ? (m.role === "assistant" ? <Rich text={m.content} /> : m.content) : <Typing />}
                        {m.role === "assistant" && m.content && !(sending && i === msgs.length - 1) && (
                          <button className="chat-listen" onClick={() => listen(i, m.content)} aria-label="Listen">{speakingIdx === i ? "■" : "▶"} {speakingIdx === i ? "Stop" : "Listen"}</button>
                        )}
                      </div>
                    )}
                    {m.meta && <div className="agent-meta">{m.meta}</div>}
                  </motion.div>
                ))}
              </div>
              {msgs.length <= 1 && (
                <div className="chat-suggestions">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} className="chip" onClick={() => send(s)}>{s.length > 70 ? `${s.slice(0, 68)}…”` : s}</button>
                  ))}
                </div>
              )}
              {file && (
                <div className="agent-file">📎 {file.name}<button onClick={() => setFile(null)} aria-label="Remove attachment">✕</button></div>
              )}
              <form className="chat-input" onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
                <button type="button" className={`chat-mic${recording ? " rec" : ""}`} onClick={toggleMic} disabled={sending || transcribing} aria-label={recording ? "Stop and send" : "Speak"} title="Speak in Urdu, Punjabi, Roman Urdu or English">
                  {recording ? "■" : transcribing ? "…" : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" strokeLinecap="round" /></svg>}
                </button>
                <button type="button" className="chat-mic" onClick={() => fileRef.current?.click()} disabled={sending} aria-label="Attach a screenshot or document" title="Attach a post screenshot, CV or essay">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d="M21 11.5 12.5 20a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L10.2 17.7a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" strokeLinecap="round" /></svg>
                </button>
                <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
                <input
                  autoFocus
                  dir="auto"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={recording ? "Listening… tap ■ to send" : transcribing ? "Transcribing…" : "Tell Qadam your goal, in any language"}
                  disabled={sending || recording}
                />
                <button className="btn primary" disabled={sending || (!draft.trim() && !file)}>{sending ? "…" : "Send"}</button>
              </form>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

function AgentCard({ card }: { card: Card }) {
  if (card.kind === "opportunities") {
    return (
      <div className="agent-card">
        {card.items.slice(0, 5).map((o) => (
          <Link key={o.id} href={`/opportunity/${encodeURIComponent(o.id)}`} className="agent-opp">
            <span className={`agent-fit${o.eligible ? "" : " no"}`}>{o.eligible ? o.score : "✕"}</span>
            <span className="agent-opp-main">
              <b>{o.title}</b>
              <small>{o.org}{o.deadline ? ` · ${o.daysLeft !== null && o.daysLeft >= 0 ? `${o.daysLeft} days left` : o.deadline}` : " · rolling"}</small>
            </span>
          </Link>
        ))}
      </div>
    );
  }
  if (card.kind === "trust") {
    const v = VERDICT[card.check.verdict];
    return (
      <div className={`agent-card trust-card ${card.check.verdict}`}>
        <div className="trust-head"><span className="trust-icon">{v.icon}</span><b>{v.label}</b><span className="trust-score">{card.check.score}/100</span></div>
        <div className="trust-title">{card.title}</div>
        <ul className="trust-signals">
          {card.check.signals.slice(0, 6).map((s, i) => <li key={i} className={s.kind}>{s.text}</li>)}
        </ul>
        {!!card.check.sources.length && (
          <div className="trust-sources">Google: {card.check.sources.slice(0, 3).map((s, i) => <a key={i} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}</div>
        )}
        {card.check.officialUrl && <a className="trust-official" href={card.check.officialUrl} target="_blank" rel="noreferrer">Official page ↗</a>}
      </div>
    );
  }
  return (
    <Link href={`/opportunity/${encodeURIComponent(card.id)}#prepare`} className="agent-card agent-plan">
      <div className="agent-plan-title">🗓 Plan · {card.title}</div>
      <ol>{card.steps.slice(0, 5).map((s, i) => <li key={i}><span>{s.due.slice(5)}</span>{s.title}</li>)}</ol>
      {card.steps.length > 5 && <small>+{card.steps.length - 5} more steps · open the plan →</small>}
    </Link>
  );
}

function Typing() {
  return (
    <span className="typing">
      <span /><span /><span />
    </span>
  );
}
