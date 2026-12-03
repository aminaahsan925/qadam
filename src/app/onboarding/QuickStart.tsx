"use client";

import { friendlyError } from "@/lib/friendly";
import { AnimatePresence, motion, animate } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Level } from "@/lib/types";
import { LANGS, LANG_LABEL, isRtl, type Lang } from "@/lib/language";

/**
 * The 30-second start: four screens of taps, no typing needed. Qadam shows what
 * the student qualifies for straight away; voice and CV are optional extras.
 */

const ease = [0.22, 1, 0.36, 1] as const;
const YEAR = new Date().getFullYear();

type Copy = {
  hi: (n: string) => string; sub: string; level: string; field: string; other: string; cgpa: string; percent: string; year: string; graduated: string;
  city: string; want: string; fees: string; yes: string; no: string; next: string; go: string; voice: string; cv: string; finding: string;
  qualify: string; funded: string; soon: string; show: string; alerts: string; step: (i: number) => string;
  wants: [string, string][];
};
const COPY: Record<Lang, Copy> = {
  en: {
    hi: (n) => `Salam${n ? `, ${n}` : ""}! 4 quick taps.`, sub: "Then Qadam shows everything you qualify for. Under a minute.",
    level: "What are you studying?", field: "Your field", other: "Other…", cgpa: "Your CGPA", percent: "I have a percentage", year: "Graduating in", graduated: "Already graduated",
    city: "Where are you from?", want: "What are you looking for?", fees: "Would paying fees be hard for your family?", yes: "Yes, it's hard", no: "No",
    next: "Next →", go: "Show my matches →", voice: "Rather talk? 🎤", cv: "Fill from my CV 📄", finding: "Checking you against every live opportunity…",
    qualify: "opportunities you qualify for", funded: "fully funded", soon: "closing this month", show: "Show me →", alerts: "Get WhatsApp alerts for new ones",
    step: (i) => `Step ${i} of 4`,
    wants: [["Scholarship abroad", "a fully funded scholarship abroad"], ["Scholarship in Pakistan", "a need-based or merit scholarship in Pakistan"], ["Internship", "a paid internship"], ["Hackathon", "hackathons and competitions"], ["Fellowship / exchange", "a fellowship or exchange programme"]],
  },
  roman: {
    hi: (n) => `Salam${n ? ` ${n}` : ""}! Bas 4 taps.`, sub: "Phir Qadam aap ko sab dikhaye ga jis ke liye aap eligible hain. Ek minute se kam.",
    level: "Aap kya parh rahe hain?", field: "Aap ki field", other: "Koi aur…", cgpa: "Aap ka CGPA", percent: "Mere paas percentage hai", year: "Graduation kab hai?", graduated: "Graduate ho chuka/chuki",
    city: "Aap kahan se hain?", want: "Aap ko kya chahiye?", fees: "Kya fees dena ghar walon ke liye mushkil hai?", yes: "Haan, mushkil hai", no: "Nahi",
    next: "Aagay →", go: "Mere matches dikhayein →", voice: "Bol kar batana hai? 🎤", cv: "CV se bharein 📄", finding: "Har live opportunity se aap ko match kar rahe hain…",
    qualify: "opportunities jin ke liye aap eligible hain", funded: "fully funded", soon: "is mahine band", show: "Dikhayein →", alerts: "Nayi opportunities ke WhatsApp alerts lein",
    step: (i) => `${i} / 4`,
    wants: [["Bahar scholarship", "a fully funded scholarship abroad"], ["Pakistan mein scholarship", "a need-based or merit scholarship in Pakistan"], ["Internship", "a paid internship"], ["Hackathon", "hackathons and competitions"], ["Fellowship / exchange", "a fellowship or exchange programme"]],
  },
  ur: {
    hi: (n) => `سلام${n ? ` ${n}` : ""}! بس 4 ٹیپ۔`, sub: "پھر قدم آپ کو وہ سب دکھائے گا جس کے لیے آپ اہل ہیں۔ ایک منٹ سے کم۔",
    level: "آپ کیا پڑھ رہے ہیں؟", field: "آپ کی فیلڈ", other: "کوئی اور…", cgpa: "آپ کا سی جی پی اے", percent: "میرے پاس فیصد ہے", year: "گریجویشن کب ہے؟", graduated: "گریجویٹ ہو چکے",
    city: "آپ کہاں سے ہیں؟", want: "آپ کو کیا چاہیے؟", fees: "کیا فیس دینا گھر والوں کے لیے مشکل ہے؟", yes: "ہاں، مشکل ہے", no: "نہیں",
    next: "آگے ←", go: "میرے میچز دکھائیں ←", voice: "بول کر بتانا ہے؟ 🎤", cv: "سی وی سے بھریں 📄", finding: "ہر موقع سے آپ کو ملا رہے ہیں…",
    qualify: "مواقع جن کے لیے آپ اہل ہیں", funded: "مکمل فنڈڈ", soon: "اس مہینے بند", show: "دکھائیں ←", alerts: "نئے مواقع کے واٹس ایپ الرٹس لیں",
    step: (i) => `${i} / 4`,
    wants: [["باہر اسکالرشپ", "a fully funded scholarship abroad"], ["پاکستان میں اسکالرشپ", "a need-based or merit scholarship in Pakistan"], ["انٹرنشپ", "a paid internship"], ["ہیکاتھون", "hackathons and competitions"], ["فیلوشپ / ایکسچینج", "a fellowship or exchange programme"]],
  },
  pa: {
    hi: (n) => `سلام${n ? ` ${n}` : ""}! بس 4 ٹیپ۔`, sub: "فیر قدم تہانوں اوہ سب وکھائے گا جیہدے لئی تسیں اہل او۔",
    level: "تسیں کی پڑھ رہے او؟", field: "تہاڈی فیلڈ", other: "کوئی ہور…", cgpa: "تہاڈا سی جی پی اے", percent: "میرے کول فیصد اے", year: "گریجویشن کدوں اے؟", graduated: "گریجویٹ ہو گئے",
    city: "تسیں کتھوں او؟", want: "تہانوں کی چاہیدا اے؟", fees: "کی فیس دینا گھر والیاں لئی اوکھا اے؟", yes: "ہاں، اوکھا اے", no: "نہیں",
    next: "اگے ←", go: "میرے میچ وکھاؤ ←", voice: "بول کے دسنا اے؟ 🎤", cv: "سی وی توں بھرو 📄", finding: "ہر موقعے نال تہانوں ملا رہے آں…",
    qualify: "موقعے جنہاں لئی تسیں اہل او", funded: "پوری فنڈنگ", soon: "ایس مہینے بند", show: "وکھاؤ ←", alerts: "نویں موقعیاں دے واٹس ایپ الرٹ لوو",
    step: (i) => `${i} / 4`,
    wants: [["باہر سکالرشپ", "a fully funded scholarship abroad"], ["پاکستان وچ سکالرشپ", "a need-based or merit scholarship in Pakistan"], ["انٹرنشپ", "a paid internship"], ["ہیکاتھون", "hackathons and competitions"], ["فیلوشپ", "a fellowship or exchange programme"]],
  },
};

const LEVELS: [Level, string][] = [["bachelor", "Bachelor's (BS)"], ["master", "Master's (MS/MPhil)"], ["phd", "PhD"]];
const FIELDS = ["Computer Science", "Software Engineering", "Electrical Engineering", "Mechanical Engineering", "Civil Engineering", "Medicine", "Business", "Economics", "Social Sciences", "Biology", "Arts & Design", "Education"];
const CITIES = ["Lahore", "Karachi", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Peshawar", "Quetta", "Hyderabad", "Gujranwala", "Sialkot", "Bahawalpur"];

interface Reveal { count: number; funded: number; soon: number; top: { id: string; title: string; score: number; daysLeft: number | null }[] }

export default function QuickStart({ name, email, initialLang = "roman", advanced }: { name: string; email: string; initialLang?: Lang; advanced?: ReactNode }) {
  const router = useRouter();
  const [lang, setLang] = useState<Lang>(initialLang);
  const [mode, setMode] = useState<"quick" | "advanced">("quick");
  const [step, setStep] = useState(1);
  const [level, setLevel] = useState<Level | null>(null);
  const [field, setField] = useState("");
  const [otherField, setOtherField] = useState(false);
  const [cgpa, setCgpa] = useState(3.2);
  const [percent, setPercent] = useState(false);
  const [gradYear, setGradYear] = useState<number | null>(null);
  const [city, setCity] = useState("");
  const [otherCity, setOtherCity] = useState(false);
  const [wants, setWants] = useState<string[]>([]);
  const [need, setNeed] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const c = COPY[lang];
  const first = name.split(" ")[0] ?? "";
  const rtl = lang === "ur" || lang === "pa";

  const ready = [Boolean(level && field), gradYear !== null, Boolean(city.trim()), wants.length > 0 && need !== null][step - 1];

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const goals = wants.map((w) => c.wants.find(([label]) => label === w)?.[1] ?? w).join("; ");
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, level, field, cgpa: Number(cgpa.toFixed(2)), gradYear, city: city.trim(), country: "Pakistan", financialNeed: need === true, goals: goals ? `Looking for ${goals}` : "", skills: [], language: lang }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? j.errors?.join(", ") ?? "Couldn't save. Try again.");
      const feed = await (await fetch("/api/feed")).json();
      type M = { eligible: boolean; score: number; daysLeft: number | null; opportunity: { id: string; title: string; amount?: string } };
      const ok = ((feed.feed ?? []) as M[]).filter((m) => m.eligible);
      setReveal({
        count: ok.length,
        funded: ok.filter((m) => /fully funded|full scholarship|full tuition|all expenses/i.test(m.opportunity.amount ?? "")).length,
        soon: ok.filter((m) => m.daysLeft !== null && m.daysLeft >= 0 && m.daysLeft <= 30).length,
        top: [...ok].sort((a, b) => b.score - a.score).slice(0, 3).map((m) => ({ id: m.opportunity.id, title: m.opportunity.title, score: m.score, daysLeft: m.daysLeft })),
      });
      try { localStorage.setItem(`qadam-intro-${email}`, "1"); } catch {}
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  function next() {
    if (!ready) return;
    if (step < 4) setStep(step + 1);
    else void save();
  }

  if (mode === "advanced" && advanced) {
    return (
      <>
        {advanced}
        <button className="qs-back-quick" onClick={() => setMode("quick")}>← 4 taps instead</button>
      </>
    );
  }

  return (
    <main className={`qs${rtl ? " rtl" : ""}`} dir={rtl ? "rtl" : "ltr"}>
      <header className="qs-head">
        <span className="brand-mark"><span className="ur">قدم</span></span>
        <div className="qs-langs" role="radiogroup" aria-label="Language">
          {LANGS.map((l) => (
            <button key={l} role="radio" aria-checked={lang === l} className={`chip${lang === l ? " active" : ""}`} onClick={() => setLang(l)}>{LANG_LABEL[l]}</button>
          ))}
        </div>
      </header>

      {reveal ? (
        <RevealView reveal={reveal} c={c} onGo={() => router.push("/feed")} onAlerts={() => router.push("/reminders")} />
      ) : saving ? (
        <div className="qs-finding"><span className="pulse" /> {c.finding}</div>
      ) : (
        <>
          <div className="qs-progress" aria-label={c.step(step)}>
            {[1, 2, 3, 4].map((i) => <span key={i} className={i <= step ? "on" : ""} />)}
          </div>
          {step === 1 && (
            <div className="qs-intro">
              <h1 dir="auto" className={isRtl(c.hi(first)) ? "ur-text" : ""}>{c.hi(first)}</h1>
              <p>{c.sub}</p>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.section key={step} className="qs-step" initial={{ opacity: 0, x: rtl ? -24 : 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: rtl ? 24 : -24 }} transition={{ duration: 0.22, ease }}>
              {step === 1 && (
                <>
                  <h2>{c.level}</h2>
                  <div className="qs-chips">
                    {LEVELS.map(([v, l]) => <button key={v} className={`qs-chip${level === v ? " on" : ""}`} onClick={() => setLevel(v)}>{l}</button>)}
                  </div>
                  <h2>{c.field}</h2>
                  <div className="qs-chips">
                    {FIELDS.map((f) => <button key={f} className={`qs-chip${field === f && !otherField ? " on" : ""}`} onClick={() => { setOtherField(false); setField(f); }}>{f}</button>)}
                    <button className={`qs-chip${otherField ? " on" : ""}`} onClick={() => { setOtherField(true); setField(""); }}>{c.other}</button>
                  </div>
                  {otherField && <input className="qs-input" autoFocus value={field} onChange={(e) => setField(e.target.value)} placeholder="e.g. Pharmacy" />}
                </>
              )}
              {step === 2 && (
                <>
                  <h2>{c.cgpa}</h2>
                  <div className="qs-cgpa">
                    <div className="qs-cgpa-value num">{percent ? `${Math.round(cgpa * 25)}%` : cgpa.toFixed(2)}<small>{percent ? "" : " / 4"}</small></div>
                    <input type="range" min={percent ? 1.6 : 2} max={4} step={percent ? 0.04 : 0.01} value={cgpa} onChange={(e) => setCgpa(Number(e.target.value))} aria-label={c.cgpa} />
                    <label className="qs-check"><input type="checkbox" checked={percent} onChange={(e) => setPercent(e.target.checked)} /> {c.percent}</label>
                  </div>
                  <h2>{c.year}</h2>
                  <div className="qs-chips">
                    <button className={`qs-chip${gradYear === YEAR - 1 ? " on" : ""}`} onClick={() => setGradYear(YEAR - 1)}>{c.graduated}</button>
                    {[0, 1, 2, 3, 4].map((d) => <button key={d} className={`qs-chip${gradYear === YEAR + d ? " on" : ""}`} onClick={() => setGradYear(YEAR + d)}>{YEAR + d}</button>)}
                  </div>
                </>
              )}
              {step === 3 && (
                <>
                  <h2>{c.city}</h2>
                  <div className="qs-chips">
                    {CITIES.map((x) => <button key={x} className={`qs-chip${city === x && !otherCity ? " on" : ""}`} onClick={() => { setOtherCity(false); setCity(x); }}>{x}</button>)}
                    <button className={`qs-chip${otherCity ? " on" : ""}`} onClick={() => { setOtherCity(true); setCity(""); }}>{c.other}</button>
                  </div>
                  {otherCity && <input className="qs-input" autoFocus value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Sukkur" />}
                </>
              )}
              {step === 4 && (
                <>
                  <h2>{c.want}</h2>
                  <div className="qs-chips">
                    {c.wants.map(([label]) => (
                      <button key={label} className={`qs-chip${wants.includes(label) ? " on" : ""}`} onClick={() => setWants((w) => (w.includes(label) ? w.filter((x) => x !== label) : [...w, label]))}>{label}</button>
                    ))}
                  </div>
                  <h2>{c.fees}</h2>
                  <div className="qs-chips">
                    <button className={`qs-chip${need === true ? " on" : ""}`} onClick={() => setNeed(true)}>{c.yes}</button>
                    <button className={`qs-chip${need === false ? " on" : ""}`} onClick={() => setNeed(false)}>{c.no}</button>
                  </div>
                </>
              )}
            </motion.section>
          </AnimatePresence>

          {error && <div className="banner danger" role="alert">{error}</div>}

          <div className="qs-foot">
            {step > 1 && <button className="btn" onClick={() => setStep(step - 1)} aria-label="Back">{rtl ? "→" : "←"}</button>}
            <button className="btn primary qs-next" onClick={next} disabled={!ready}>{step < 4 ? c.next : c.go}</button>
          </div>
          {advanced && step === 1 && (
            <div className="qs-alt">
              <button onClick={() => setMode("advanced")}>{c.voice}</button>
              <button onClick={() => setMode("advanced")}>{c.cv}</button>
            </div>
          )}
        </>
      )}
    </main>
  );
}

function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const ctl = animate(0, to, { duration: 1.1, ease: "easeOut", onUpdate: (v) => { if (ref.current) ref.current.textContent = String(Math.round(v)); } });
    return () => ctl.stop();
  }, [to]);
  return <span ref={ref}>0</span>;
}

function RevealView({ reveal, c, onGo, onAlerts }: { reveal: Reveal; c: Copy; onGo: () => void; onAlerts: () => void }) {
  return (
    <motion.section className="qs-reveal" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease }}>
      <div className="qs-big num"><CountUp to={reveal.count} /></div>
      <div className="qs-big-label">{c.qualify}</div>
      <div className="qs-pills">
        <span><b className="num">{reveal.funded}</b> {c.funded}</span>
        <span><b className="num">{reveal.soon}</b> {c.soon}</span>
      </div>
      <ol className="qs-top">
        {reveal.top.map((t, i) => (
          <motion.li key={t.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 + i * 0.12 }}>
            <span className="qs-top-score num">{t.score}</span>
            <span className="qs-top-title">{t.title}</span>
            {t.daysLeft !== null && t.daysLeft >= 0 && <span className="qs-top-days">{t.daysLeft}d</span>}
          </motion.li>
        ))}
      </ol>
      <button className="btn primary qs-next" onClick={onGo}>{c.show}</button>
      <button className="qs-link" onClick={onAlerts}>📲 {c.alerts}</button>
    </motion.section>
  );
}
