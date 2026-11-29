"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Profile } from "@/lib/types";

export default function ProfileForm({ initial }: { initial: Profile }) {
  const router = useRouter();
  const [p, setP] = useState<Profile>(initial);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const update = <K extends keyof Profile>(k: K, v: Profile[K]) => setP((old) => ({ ...old, [k]: v }));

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
    setTimeout(() => setSaved(false), 1500);
  }

  return (
    <form className="panel form" onSubmit={save}>
      {saved && <div className="banner ok full">Saved. The feed just updated.</div>}
      {errors.length > 0 && <div className="banner danger full">{errors.join(". ")}</div>}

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
      <label>CGPA (out of 4)
        <input type="number" step="0.01" min={0} max={4} value={p.cgpa} onChange={(e) => update("cgpa", Number(e.target.value))} />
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
      <label className="full">Skills <span className="hint">Comma-separated. The matcher reads them literally.</span>
        <input value={p.skills.join(", ")} onChange={(e) => update("skills", e.target.value.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))} placeholder="python, react, sql, research, leadership" />
      </label>
      <label className="full">Languages <span className="hint">Include English if you work in it.</span>
        <input value={p.languages.join(", ")} onChange={(e) => update("languages", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} placeholder="English, Urdu" />
      </label>
      <label className="full">A concrete achievement <span className="hint">One or two sentences. The agent quotes it in your statement.</span>
        <textarea value={p.achievements} onChange={(e) => update("achievements", e.target.value)} placeholder="Built a donation-tracking app used by three local charities, handling about 400 records a month." />
      </label>
      <label className="full">Your goals
        <textarea value={p.goals} onChange={(e) => update("goals", e.target.value)} placeholder="I want to build data tools for small organisations in Pakistan and lead a team doing it at scale." />
      </label>
      <div className="full check">
        <input id="need" type="checkbox" checked={p.financialNeed} onChange={(e) => update("financialNeed", e.target.checked)} />
        <label htmlFor="need" style={{ display: "inline" }}>I would qualify for need-based support</label>
      </div>
      <div className="full actions" style={{ justifyContent: "flex-end" }}>
        <button className="btn primary" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
      </div>
    </form>
  );
}
