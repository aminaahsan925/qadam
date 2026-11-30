"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { STEPS, fillAsk } from "@/lib/onboarding";
import type { Profile } from "@/lib/types";

interface Msg { role: "agent" | "student"; text: string }

export default function OnboardChat({ name }: { name: string }) {
  const router = useRouter();
  const [profile, setProfile] = useState<Partial<Profile>>({ name });
  const [stepIdx, setStepIdx] = useState(0);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [saving, setSaving] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Seed the first question
  useEffect(() => {
    if (messages.length === 0) {
      const step = STEPS[0];
      setMessages([{ role: "agent", text: fillAsk(step.ask, { name }) }]);
    }
  }, [messages.length, name]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    inputRef.current?.focus();
  }, [messages]);

  async function submit(text?: string) {
    const answer = (text ?? draft).trim();
    if (!answer || saving) return;
    const step = STEPS[stepIdx];
    const nextProfile = step.parse(answer, profile);
    setProfile(nextProfile);
    setDraft("");
    const nextMessages: Msg[] = [...messages, { role: "student", text: answer }];
    const nextStepIdx = stepIdx + 1;

    if (STEPS[nextStepIdx]?.id === "done") {
      nextMessages.push({ role: "agent", text: STEPS[nextStepIdx].ask });
      setMessages(nextMessages);
      setSaving(true);
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...nextProfile, languages: ["English", "Urdu"], experienceYears: 0 }),
      }).catch(() => null);
      const body = res ? await res.json().catch(() => ({})) : {};
      if (!res?.ok) {
        // Send the student back to the question that failed validation instead of looping.
        const errors: string[] = body.errors ?? [body.error ?? "I couldn't save that — please check your connection."];
        const back = STEPS.findIndex((s) =>
          errors.some((e) => new RegExp(s.id === "gradYear" ? "graduation" : s.id === "cgpa" ? "cgpa" : `^${s.id}`, "i").test(e)),
        );
        const retry = back >= 0 ? back : 0;
        setSaving(false);
        setMessages([...nextMessages.slice(0, -1), { role: "agent", text: `${errors.join(". ")}. ${fillAsk(STEPS[retry].ask, nextProfile)}` }]);
        setStepIdx(retry);
        return;
      }
      setTimeout(() => router.push("/feed"), 700);
      return;
    }
    const nextStep = STEPS[nextStepIdx];
    nextMessages.push({ role: "agent", text: fillAsk(nextStep.ask, nextProfile) });
    setMessages(nextMessages);
    setStepIdx(nextStepIdx);
  }

  async function useSample() {
    if (saving) return;
    setSaving(true);
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "sample" }),
    }).catch(() => null);
    if (res?.ok) router.push("/feed");
    else setSaving(false);
  }

  const step = STEPS[Math.min(stepIdx, STEPS.length - 1)];
  const progress = Math.min(1, stepIdx / (STEPS.length - 1));

  return (
    <main className="onboard-wrap">
      <div className="onboard-head">
        <div className="brand-mark"><span className="ur">قدم</span></div>
        <div>
          <div className="brand-name">Qadam · First conversation</div>
          <div className="brand-tag">Step {Math.min(stepIdx + 1, STEPS.length - 1)} of {STEPS.length - 1}</div>
        </div>
        <div className="onboard-progress"><div style={{ width: `${progress * 100}%` }} /></div>
      </div>
      <div className="onboard-chat" ref={scrollRef}>
        <AnimatePresence initial={false}>
          {messages.map((m, i) => (
            <motion.div
              key={i}
              className={`bubble ${m.role === "agent" ? "assistant" : "user"}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
            >
              {m.text}
            </motion.div>
          ))}
          {saving && (
            <motion.div className="bubble assistant" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <Dots />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <form className="onboard-input" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={step.placeholder ?? "Type your answer…"}
          disabled={saving || step.id === "done"}
        />
        <button className="btn primary" disabled={saving || !draft.trim()}>{saving ? "Saving…" : "Reply →"}</button>
      </form>
      {stepIdx < STEPS.length - 1 && (
        <button type="button" className="btn ghost onboard-skip" onClick={useSample} disabled={saving}>
          Skip for now — explore with a sample profile
        </button>
      )}
    </main>
  );
}

function Dots() {
  return (
    <span className="typing"><span /><span /><span /></span>
  );
}
