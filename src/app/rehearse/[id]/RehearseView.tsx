"use client";

import Progress from "@/app/Progress";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

interface Question { prompt: string; focus: string }
interface Score { overall: number; specificity: number; structure: number; length: number; feedback: string }
interface AnswerRecord { text: string; score: Score }

export default function RehearseView({ id, studentName }: { id: string; studentName: string }) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [title, setTitle] = useState("");
  const [org, setOrg] = useState("");
  const [idx, setIdx] = useState(0);
  const [transcript, setTranscript] = useState("");
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState<"en-US" | "ur-PK">("en-US");
  const [history, setHistory] = useState<AnswerRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const recRef = useRef<any>(null);

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/rehearse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "start", oppId: id }),
      });
      const j = await r.json();
      setQuestions(j.questions || []);
      setTitle(j.opportunity?.title ?? id);
      setOrg(j.opportunity?.org ?? "");
    })();
  }, [id]);

  function toggleMic() {
    const SR = (globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition;
    if (!SR) {
      alert("Voice input needs Chrome, Edge or Safari. Type your answer instead.");
      return;
    }
    if (listening) { recRef.current?.stop(); setListening(false); return; }
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = true;
    let final = "";
    rec.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) final += r[0].transcript + " ";
        else interim += r[0].transcript;
      }
      setTranscript((final + interim).trim());
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  async function submit() {
    if (!transcript.trim() || busy) return;
    setBusy(true);
    try {
      const r = await fetch("/api/rehearse", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "score", oppId: id, questionIdx: idx, question: questions[idx], answer: transcript }),
      });
      const j = await r.json();
      if (!r.ok || !j.score) {
        alert(j.error ?? "Couldn't score that answer. Please try again.");
        setBusy(false);
        return;
      }
      const rec: AnswerRecord = { text: transcript, score: j.score };
      setHistory((h) => [...h, rec]);
      setTranscript("");
      if (idx + 1 < questions.length) setIdx(idx + 1);
    } catch (e) { alert(String(e)); }
    setBusy(false);
  }

  const q = questions[idx];
  const done = history.length === questions.length && questions.length > 0;
  const avg = history.length ? Math.round(history.reduce((a, b) => a + b.score.overall, 0) / history.length) : 0;

  return (
    <main className="wrap" style={{ maxWidth: 820 }}>
      <Link className="back" href="/feed">← Back to the feed</Link>
      <section className="lead" style={{ maxWidth: 680 }}>
        <div className="kicker">Interview rehearser · {org}</div>
        <h1>Let's prepare you for <em>{title}</em>.</h1>
        <p>Answer out loud in English or Urdu. Qadam scores each answer live and tells you the single sharpest thing to change.</p>
      </section>

      <div className="reh-progress">
        {questions.map((_, i) => (
          <span key={i} className={i < idx ? "done" : i === idx ? "active" : ""} />
        ))}
      </div>

      {q && !done && (
        <motion.section
          key={idx}
          className="panel"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
        >
          <div className="reh-qnum">Question {idx + 1} of {questions.length} · {q.focus}</div>
          <h2 className="reh-q">{q.prompt}</h2>
          <div className="reh-mic-row">
            <button className={`reh-mic ${listening ? "live" : ""}`} onClick={toggleMic} type="button">
              <span className="dot" />
              {listening ? "Listening…" : lang === "ur-PK" ? "جواب دیں" : "Speak your answer"}
            </button>
            <div className="reh-lang">
              <button className={`chip ${lang === "en-US" ? "active" : ""}`} onClick={() => setLang("en-US")} type="button">English</button>
              <button className={`chip ${lang === "ur-PK" ? "active" : ""}`} onClick={() => setLang("ur-PK")} type="button">اردو</button>
            </div>
          </div>
          <textarea
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            rows={6}
            placeholder="Or type your answer here — 70 to 130 words is the sweet spot."
            style={{ marginTop: 12, minHeight: 140 }}
          />
          <div className="actions" style={{ marginTop: 14 }}>
            <button className="btn accent" onClick={submit} disabled={busy || !transcript.trim()}>{busy ? <Progress steps={["Listening back to your answer…", "Scoring structure, evidence and clarity…", "Writing feedback…"]} /> : "Submit answer →"}</button>
            <button className="btn ghost" onClick={() => setTranscript("")} disabled={!transcript}>Clear</button>
          </div>
        </motion.section>
      )}

      {done && (
        <motion.section
          className="panel"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <div className="kicker" style={{ color: "var(--brand)" }}>Rehearsal complete</div>
          <h2 style={{ fontFamily: "var(--serif)", fontSize: 32, marginTop: 8 }}>Average {avg} / 100</h2>
          <p style={{ marginTop: 8 }}>You answered {history.length} questions. Review them below, then go into the real interview knowing what you'd change.</p>
        </motion.section>
      )}

      {history.length > 0 && (
        <section style={{ marginTop: 24, display: "grid", gap: 14 }}>
          <div className="sec" style={{ margin: 0 }}>
            <h2>Your run</h2>
            <div className="ruled" />
            <div className="right">{history.length} / {questions.length}</div>
          </div>
          {history.map((h, i) => (
            <motion.div
              key={i}
              className="panel"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
            >
              <div className="reh-qnum">Q{i + 1} · {questions[i]?.focus}</div>
              <div style={{ marginTop: 6, fontFamily: "var(--serif)", fontSize: 18, fontWeight: 500 }}>{questions[i]?.prompt}</div>
              <div className="reh-answer">{h.text}</div>
              <div className="reh-metrics">
                <Metric label="Specificity" value={h.score.specificity} />
                <Metric label="Structure" value={h.score.structure} />
                <Metric label="Length" value={h.score.length} />
                <Metric label="Overall" value={h.score.overall} highlight />
              </div>
              <p style={{ marginTop: 12, color: "var(--ink-2)" }}>{h.score.feedback}</p>
            </motion.div>
          ))}
        </section>
      )}
    </main>
  );
}

function Metric({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={`reh-metric${highlight ? " big" : ""}`}>
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
    </div>
  );
}
