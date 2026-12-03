"use client";

import Progress from "@/app/Progress";
import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { isRtl, type Lang } from "@/lib/language";
import { speak, stopSpeaking } from "../../voice";

interface Step { id: string; title: string; detail: string; due: string; kind: string; link?: string }
interface Plan {
  headline: string; language: Lang; deadline: string | null; steps: Step[];
  answers: { question: string; answer: string }[];
  hackathon?: { ideas: { name: string; pitch: string; why: string }[]; team: string[]; pitch: string[] };
  tips: string[]; via: "gemini" | "rules";
}

const KIND_LABEL: Record<string, string> = { research: "Research", docs: "Documents", writing: "Writing", practice: "Practice", team: "Team", build: "Build", submit: "Submit" };
const ease = [0.22, 1, 0.36, 1] as const;

function when(due: string): string {
  const d = new Date(`${due}T00:00:00Z`);
  const today = new Date();
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const days = Math.round((d.getTime() - t0) / 86_400_000);
  const label = d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `${label} · ${days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`}`;
}

export default function PrepPlan({ id }: { id: string }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [speaking, setSpeaking] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const storeKey = `qadam-prep-${id}`;

  async function load(refresh = false) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/prepare/${id}${refresh ? "?refresh=1" : ""}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't build the plan.");
      setPlan(j.plan);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    try {
      setDone(JSON.parse(localStorage.getItem(storeKey) ?? "{}"));
    } catch {}
    if (window.location.hash === "#prepare") setTimeout(() => document.getElementById("prepare")?.scrollIntoView({ behavior: "smooth" }), 600);
    return () => stopSpeaking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function toggle(stepId: string) {
    const next = { ...done, [stepId]: !done[stepId] };
    setDone(next);
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
    } catch {}
  }

  const count = plan ? plan.steps.filter((s) => done[s.id]).length : 0;
  const rtl = plan ? isRtl(plan.headline) : false;

  return (
    <section id="prepare" className="panel prep">
      <div className="prep-head">
        <div>
          <div className="kicker">Prepare me fully{plan?.via === "gemini" ? " · planned by Gemini" : ""}</div>
          {plan ? (
            <h2 dir="auto" className={`prep-headline${rtl ? " ur-text" : ""}`}>{plan.headline}</h2>
          ) : (
            <h2 className="prep-headline">{busy ? <Progress steps={["Reading the requirements…", "Counting back from the deadline…", "Listing documents, tests and references…", "Writing your step-by-step plan…"]} every={4000} /> : "Your plan"}</h2>
          )}
        </div>
        {plan && (
          <div className="prep-progress" aria-label={`${count} of ${plan.steps.length} done`}>
            <svg viewBox="0 0 36 36" width="64" height="64" aria-hidden>
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--line)" strokeWidth="3" />
              <motion.circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" transform="rotate(-90 18 18)"
                strokeDasharray={97.4} animate={{ strokeDashoffset: 97.4 * (1 - count / Math.max(1, plan.steps.length)) }} transition={{ duration: 0.5, ease }} />
            </svg>
            <span className="num">{count}/{plan.steps.length}</span>
          </div>
        )}
      </div>

      {error && <div className="banner danger" style={{ marginTop: 12 }}>{error}</div>}
      {busy && !plan && <div className="prep-skeleton">{Array.from({ length: 5 }).map((_, i) => <span key={i} />)}</div>}

      {plan && (
        <>
          <div className="prep-tools">
            <button className="btn sm" onClick={() => (speaking ? stopSpeaking() : speak(`${plan.headline} ${plan.steps.map((s, i) => `${i + 1}. ${s.title}.`).join(" ")}`, plan.language, setSpeaking))}>
              {speaking ? "■ Stop" : "▶ Listen to the plan"}
            </button>
            <button className="btn sm ghost" onClick={() => load(true)} disabled={busy}>{busy ? "Rebuilding…" : "↻ Rebuild"}</button>
          </div>

          <ol className="prep-steps">
            {plan.steps.map((s, i) => (
              <motion.li key={s.id} className={`prep-step${done[s.id] ? " done" : ""}`} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05, duration: 0.35, ease }}>
                <button className="prep-check" onClick={() => toggle(s.id)} aria-pressed={!!done[s.id]} aria-label={`Mark "${s.title}" done`}>{done[s.id] ? "✓" : i + 1}</button>
                <div className="prep-step-body">
                  <div className="prep-step-meta"><span>{when(s.due)}</span><span className="tag">{KIND_LABEL[s.kind] ?? s.kind}</span></div>
                  <div dir="auto" className={`prep-step-title${isRtl(s.title) ? " ur-text" : ""}`}>{s.title}</div>
                  <p dir="auto" className={`prep-step-detail${isRtl(s.detail) ? " ur-text" : ""}`}>{s.detail}</p>
                  {s.link && (s.link.startsWith("/") ? <Link className="prep-link" href={s.link}>Open →</Link> : s.link.startsWith("#") ? <a className="prep-link" href={s.link}>Go →</a> : <a className="prep-link" href={s.link} target="_blank" rel="noreferrer">Official page →</a>)}
                </div>
              </motion.li>
            ))}
          </ol>

          {plan.hackathon && (
            <div className="prep-hack">
              <h3>Project ideas that use your skills</h3>
              <div className="prep-ideas">
                {plan.hackathon.ideas.map((idea, i) => (
                  <motion.div key={idea.name} className="prep-idea" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.08 }}>
                    <div className="prep-idea-n">0{i + 1}</div>
                    <b dir="auto">{idea.name}</b>
                    <p dir="auto">{idea.pitch}</p>
                    <span dir="auto" className="muted">{idea.why}</span>
                  </motion.div>
                ))}
              </div>
              {(plan.hackathon.team.length > 0 || plan.hackathon.pitch.length > 0) && (
                <div className="prep-hack-cols">
                  {plan.hackathon.team.length > 0 && <div><h4>Team</h4><ul>{plan.hackathon.team.map((t) => <li key={t} dir="auto">{t}</li>)}</ul></div>}
                  {plan.hackathon.pitch.length > 0 && <div><h4>Pitch outline</h4><ol>{plan.hackathon.pitch.map((p) => <li key={p} dir="auto">{p}</li>)}</ol></div>}
                </div>
              )}
            </div>
          )}

          {plan.answers.length > 0 && (
            <div className="prep-answers">
              <h3>Drafted answers to the application questions</h3>
              {plan.answers.map((a, i) => (
                <details key={a.question} className="prep-answer" open={i === 0}>
                  <summary>{a.question}</summary>
                  <p>{a.answer}</p>
                  <button className="btn sm" onClick={() => { void navigator.clipboard?.writeText(a.answer); setCopied(i); setTimeout(() => setCopied(null), 1500); }}>{copied === i ? "Copied ✓" : "Copy"}</button>
                </details>
              ))}
            </div>
          )}

          {plan.tips.length > 0 && (
            <ul className="prep-tips">{plan.tips.map((t) => <li key={t} dir="auto" className={isRtl(t) ? "ur-text" : ""}>{t}</li>)}</ul>
          )}
        </>
      )}
    </section>
  );
}
