"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Profile } from "@/lib/types";

/**
 * Browser speech recognition. Supports Urdu ("ur-PK") and English.
 * Falls back silently if the browser lacks SpeechRecognition.
 */
function useSpeech(onText: (text: string) => void, lang: string) {
  const [live, setLive] = useState(false);
  const [supported, setSupported] = useState(true);
  const recRef = useRef<any>(null);
  useEffect(() => {
    const SR = (globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition;
    if (!SR) setSupported(false);
  }, []);
  function toggle() {
    const SR = (globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition;
    if (!SR) return;
    if (live) {
      recRef.current?.stop();
      setLive(false);
      return;
    }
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
      onText((final + interim).trim());
    };
    rec.onend = () => setLive(false);
    rec.onerror = () => setLive(false);
    recRef.current = rec;
    rec.start();
    setLive(true);
  }
  return { live, supported, toggle };
}

export default function ProfileForm({ initial }: { initial: Profile }) {
  const router = useRouter();
  const [p, setP] = useState<Profile>(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [voiceLang, setVoiceLang] = useState<"ur-PK" | "en-US">("en-US");

  const update = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((old) => ({ ...old, [k]: v }));

  const achSpeech = useSpeech((t) => update("achievements", t), voiceLang);
  const goalSpeech = useSpeech((t) => update("goals", t), voiceLang);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrors([]);
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(p),
    });
    const body = await res.json();
    setSaving(false);
    if (!res.ok) {
      setErrors(body.errors ?? ["Could not save"]);
      return;
    }
    setSaved(true);
    router.refresh();
    setTimeout(() => setSaved(false), 2000);
  }

  const showVoice = achSpeech.supported;

  return (
    <form className="panel form" onSubmit={save}>
      {saved && <div className="banner ok full">Saved. The feed just updated.</div>}
      {errors.length > 0 && <div className="banner danger full">{errors.join(". ")}</div>}

      {showVoice && (
        <div className="full" style={{ display: "flex", alignItems: "center", gap: 10, padding: 12, background: "var(--bg-elev)", border: "1px solid var(--line)", borderRadius: 10 }}>
          <span className="hint" style={{ fontSize: 13, color: "var(--muted)" }}>Voice input language</span>
          <label className="check" style={{ padding: "6px 10px", gap: 6 }}>
            <input type="radio" name="vl" checked={voiceLang === "en-US"} onChange={() => setVoiceLang("en-US")} />
            English
          </label>
          <label className="check" style={{ padding: "6px 10px", gap: 6 }}>
            <input type="radio" name="vl" checked={voiceLang === "ur-PK"} onChange={() => setVoiceLang("ur-PK")} />
            اردو
          </label>
        </div>
      )}

      <label>Full name
        <input value={p.name} onChange={(e) => update("name", e.target.value)} required />
      </label>
      <label>Degree level
        <select value={p.level} onChange={(e) => update("level", e.target.value as Profile["level"])}>
          <option value="bachelor">Bachelor</option>
          <option value="master">Master</option>
          <option value="phd">PhD</option>
        </select>
      </label>
      <label>Field of study
        <input value={p.field} onChange={(e) => update("field", e.target.value)} placeholder="Computer Science" />
      </label>
      <label>University
        <input value={p.university ?? ""} onChange={(e) => update("university", e.target.value || undefined)} placeholder="e.g. FAST-NUCES Lahore" />
      </label>
      <label>CGPA (out of 4)
        <input type="number" step="0.01" min={0} max={4} value={Math.round(p.cgpa * 100) / 100} onChange={(e) => update("cgpa", Math.round(Number(e.target.value) * 100) / 100)} />
      </label>
      <label>Graduation year
        <input type="number" min={2000} max={2040} value={p.gradYear} onChange={(e) => update("gradYear", Number(e.target.value))} />
      </label>
      <label>Years of experience
        <input type="number" min={0} max={30} value={p.experienceYears} onChange={(e) => update("experienceYears", Number(e.target.value))} />
      </label>
      <label>City
        <input value={p.city} onChange={(e) => update("city", e.target.value)} />
      </label>
      <label>Country
        <input value={p.country} onChange={(e) => update("country", e.target.value)} />
      </label>
      <fieldset className="full details">
        <legend>Optional: details some programmes check <span className="hint">Leave blank if you prefer. They only unlock or rule out listings with age, gender, domicile or English rules.</span></legend>
        <label>Birth year
          <input type="number" min={1950} max={2015} value={p.birthYear ?? ""} onChange={(e) => update("birthYear", e.target.value ? Number(e.target.value) : undefined)} placeholder="2004" />
        </label>
        <label>Gender
          <select value={p.gender ?? ""} onChange={(e) => update("gender", (e.target.value || undefined) as Profile["gender"])}>
            <option value="">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>Domicile <span className="hint">If different from your city's province</span>
          <select value={p.domicile ?? ""} onChange={(e) => update("domicile", e.target.value || undefined)}>
            <option value="">Same as my city</option>
            {["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad", "Gilgit-Baltistan", "Azad Kashmir"].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <label>English test
          <select value={p.englishTest?.kind ?? ""} onChange={(e) => update("englishTest", e.target.value ? { kind: e.target.value as NonNullable<Profile["englishTest"]>["kind"] } : undefined)}>
            <option value="">None yet</option>
            <option value="ielts">IELTS</option>
            <option value="toefl">TOEFL iBT</option>
            <option value="duolingo">Duolingo English Test</option>
            <option value="moi">English-medium degree letter (MOI)</option>
          </select>
        </label>
        {p.englishTest && p.englishTest.kind !== "moi" && (
          <label>Score
            <input type="number" step={p.englishTest.kind === "ielts" ? 0.5 : 1} min={0} value={p.englishTest.score ?? ""} onChange={(e) => update("englishTest", { kind: p.englishTest!.kind, score: e.target.value ? Number(e.target.value) : undefined })} />
          </label>
        )}
      </fieldset>
      <label className="full">Skills <span className="hint">Comma-separated. The matcher reads them literally.</span>
        <input value={p.skills.join(", ")} onChange={(e) => update("skills", e.target.value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))} placeholder="python, react, sql, research, leadership" />
      </label>
      <label className="full">Languages
        <input value={p.languages.join(", ")} onChange={(e) => update("languages", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} placeholder="English, Urdu" />
      </label>
      <label className="full">
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>A concrete achievement <span className="hint">The agent quotes this in your statement.</span></span>
          {showVoice && (
            <button type="button" className={`voice${achSpeech.live ? " live" : ""}`} onClick={achSpeech.toggle}>
              {achSpeech.live ? "Listening…" : voiceLang === "ur-PK" ? "بولیں" : "Speak"}
            </button>
          )}
        </span>
        <textarea value={p.achievements} onChange={(e) => update("achievements", e.target.value)} placeholder="Built a donation-tracking app used by three local charities, handling about 400 records a month." />
      </label>
      <label className="full">
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>Your goals</span>
          {showVoice && (
            <button type="button" className={`voice${goalSpeech.live ? " live" : ""}`} onClick={goalSpeech.toggle}>
              {goalSpeech.live ? "Listening…" : voiceLang === "ur-PK" ? "بولیں" : "Speak"}
            </button>
          )}
        </span>
        <textarea value={p.goals} onChange={(e) => update("goals", e.target.value)} placeholder="I want to build data tools for small organisations in Pakistan and lead a team doing it at scale." />
      </label>
      <div className="full check">
        <input id="need" type="checkbox" checked={p.financialNeed} onChange={(e) => update("financialNeed", e.target.checked)} />
        <label htmlFor="need" style={{ display: "inline", textTransform: "none", letterSpacing: "normal", fontSize: 14.5, color: "var(--ink)", fontWeight: 500 }}>I would qualify for need-based support</label>
      </div>
      <div className="full actions" style={{ justifyContent: "flex-end" }}>
        <button className="btn primary" disabled={saving}>{saving ? "Saving…" : "Save profile →"}</button>
      </div>
    </form>
  );
}
