"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

interface Msg { role: "user" | "assistant"; content: string }

const SUGGESTIONS = [
  "Which match should I apply to first?",
  "Draft an intro paragraph for Chevening",
  "Write me a 7-day plan to finish 3 applications",
  "What am I missing to qualify for Fulbright?",
];

const easeOut = [0.22, 1, 0.36, 1] as const;

export default function Chat() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Salam. I'm Qadam — your opportunity advisor. Ask me about any match, your statement, or how to plan your deadlines. Pick a prompt below to start.",
    },
  ]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, sending, open]);

  async function send(text: string) {
    if (!text.trim() || sending) return;
    const next: Msg[] = [...msgs, { role: "user", content: text.trim() }];
    setMsgs([...next, { role: "assistant", content: "" }]);
    setDraft("");
    setSending(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        setMsgs((cur) => cur.map((m, i, arr) => (i === arr.length - 1 ? { ...m, content: body.error ?? "Chat is unavailable right now." } : m)));
        setSending(false);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setMsgs((cur) => cur.map((m, i, arr) => (i === arr.length - 1 ? { ...m, content: acc } : m)));
      }
    } catch (e) {
      setMsgs((cur) => cur.map((m, i, arr) => (i === arr.length - 1 ? { ...m, content: String(e) } : m)));
    }
    setSending(false);
  }

  return (
    <>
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
            <motion.div
              className="sheet-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              transition={{ duration: 0.18 }}
            />
            <motion.aside
              className="chat-panel"
              initial={{ x: 40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 40, opacity: 0 }}
              transition={{ duration: 0.28, ease: easeOut }}
              role="dialog"
              aria-label="Qadam chat"
            >
              <header className="chat-head">
                <div>
                  <div className="chat-brand">
                    <span className="brand-mark"><span className="ur">قدم</span></span>
                    <span>
                      <div className="chat-title">Qadam · Advisor</div>
                      <div className="chat-sub"><span className="live" /> Powered by Google Gemini</div>
                    </span>
                  </div>
                </div>
                <button className="sheet-close" onClick={() => setOpen(false)} aria-label="Close">✕</button>
              </header>
              <div className="chat-body" ref={scrollRef}>
                {msgs.map((m, i) => (
                  <motion.div
                    key={i}
                    className={`bubble ${m.role}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    {m.content || <Typing />}
                  </motion.div>
                ))}
              </div>
              {msgs.length <= 1 && (
                <div className="chat-suggestions">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} className="chip" onClick={() => send(s)}>{s}</button>
                  ))}
                </div>
              )}
              <form
                className="chat-input"
                onSubmit={(e) => { e.preventDefault(); send(draft); }}
              >
                <input
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask about a match, your statement, your deadlines…"
                  disabled={sending}
                />
                <button className="btn primary" disabled={sending || !draft.trim()}>{sending ? "…" : "Send"}</button>
              </form>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

function Typing() {
  return (
    <span className="typing">
      <span /><span /><span />
    </span>
  );
}
