"use client";

import { friendlyError } from "@/lib/friendly";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface TraceEvent {
  at: string;
  agent: string;
  level: "start" | "progress" | "done" | "warn" | "error";
  message: string;
  ms?: number;
}
interface AgentMeta { id: string; name: string; role: string; model: string }

const easeOut = [0.22, 1, 0.36, 1] as const;

export default function CrewTrace({ onClose }: { onClose: () => void }) {
  const [crew, setCrew] = useState<AgentMeta[]>([]);
  const [events, setEvents] = useState<TraceEvent[]>([]);
  const router = useRouter();
  const [summary, setSummary] = useState<{ scanned: number; matches: number; queued: number; drafted: number; zipBytes: number; ms?: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/agents/run", { method: "POST" });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error ?? `The crew couldn't start (HTTP ${res.status}).`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done: streamDone } = await reader.read();
          if (streamDone) break;
          buf += decoder.decode(value, { stream: true });
          let idx: number;
          while ((idx = buf.indexOf("\n\n")) >= 0) {
            const block = buf.slice(0, idx).trim();
            buf = buf.slice(idx + 2);
            if (!block.startsWith("data:")) continue;
            try {
              const j = JSON.parse(block.slice(5).trim());
              if (cancelled) return;
              if (j.type === "crew") setCrew(j.agents);
              else if (j.type === "event") setEvents((cur) => [...cur, j.ev]);
              else if (j.type === "error") setError(`The crew stopped: ${j.error}`);
              else if (j.type === "done") {
                setSummary(j.summary);
                setDone(true);
                router.refresh();
              }
            } catch {}
          }
        }
      } catch (e) {
        if (!cancelled) setError(friendlyError(e));
      }
    })();
    return () => { cancelled = true; };
  }, [router]);

  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight, behavior: "smooth" });
  }, [events]);

  const activeId = events[events.length - 1]?.agent;
  const perAgent = crew.map((a) => {
    const es = events.filter((e) => e.agent === a.id);
    const last = es[es.length - 1];
    return {
      ...a,
      state: !last ? "pending" : last.level === "done" ? "done" : last.level === "error" ? "error" : "running",
      message: last?.message ?? "Waiting…",
      ms: es.find((e) => e.ms !== undefined)?.ms,
    };
  });

  return (
    <motion.div
      className="crew-scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.aside
        className="crew-panel"
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 20, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10 }}
        transition={{ duration: 0.3, ease: easeOut }}
      >
        <header className="crew-head">
          <div>
            <div className="kicker" style={{ color: "var(--brand)", marginBottom: 6 }}>Crew run · Live trace</div>
            <h2 style={{ fontFamily: "var(--serif)", fontSize: 28, fontWeight: 500, letterSpacing: "-0.02em" }}>
              {done ? "Crew complete." : "The crew is at work…"}
            </h2>
          </div>
          <button className="sheet-close" onClick={onClose} aria-label="Close">✕</button>
        </header>

        <div className="crew-body">
          <div className="crew-agents">
            {perAgent.map((a) => (
              <motion.div
                key={a.id}
                className={`crew-card ${a.state}${activeId === a.id && !done ? " active" : ""}`}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3 }}
              >
                <div className="crew-card-head">
                  <span className="crew-badge">{a.state === "running" ? <span className="pulse" /> : a.state === "done" ? "✓" : a.state === "error" ? "!" : "•"}</span>
                  <span className="crew-name">{a.name}</span>
                  <span className="crew-model">{a.ms !== undefined ? `${(a.ms / 1000).toFixed(1)}s · ` : ""}{a.model}</span>
                </div>
                <div className="crew-role">{a.role}</div>
                <div className="crew-last">{a.message}</div>
              </motion.div>
            ))}
          </div>

          <div className="crew-log">
            <div className="crew-log-head">
              <span>Trace</span>
              <span className="muted">{events.length} event{events.length === 1 ? "" : "s"}</span>
            </div>
            <div className="crew-log-body" ref={scroll}>
              <AnimatePresence initial={false}>
                {events.map((e, i) => (
                  <motion.div
                    key={`${e.at}-${i}`}
                    className={`log-row ${e.level}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                  >
                    <time>{e.at.slice(11, 19)}</time>
                    <span className="who">{e.agent}</span>
                    <span>{e.message}</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <footer className="crew-foot">
          {error && <span className="banner danger">{error}</span>}
          {summary ? (
            <div className="crew-summary">
              <Stat label="Scanned" value={summary.scanned} />
              <Stat label="Matches" value={summary.matches} />
              <Stat label="Queued" value={summary.queued} />
              <Stat label="Drafted" value={summary.drafted} />
              {summary.zipBytes > 0 && <Stat label="Zip" value={`${(summary.zipBytes / 1024).toFixed(1)} KB`} />}
              {summary.ms !== undefined && <Stat label="Time" value={`${(summary.ms / 1000).toFixed(1)}s`} />}
            </div>
          ) : <span className="muted">Streaming events from the crew in real time…</span>}
          <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            {done && summary && summary.zipBytes > 0 && (
              <a className="btn" href="/api/agents/run">Download crew zip</a>
            )}
            <button className="btn primary" onClick={onClose}>Done</button>
          </div>
        </footer>
      </motion.aside>
    </motion.div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="crew-sum">
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
    </div>
  );
}
