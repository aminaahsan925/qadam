"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { isRtl } from "@/lib/language";

interface Item { kind: string; title: string; org: string; daysLeft: number | null; deadline: string | null; url: string }
interface State {
  contact: { email: string; name: string; phone?: string; emailOn: boolean; whatsappOn: boolean; language: string; emailVerified?: boolean };
  channels: { email: boolean; whatsapp: boolean };
  preview: { subject: string; items: Item[]; line: string } | null;
}

function prettyPhone(p?: string) {
  if (!p) return "";
  return p.startsWith("92") && p.length === 12 ? `0${p.slice(2, 5)} ${p.slice(5)}` : `+${p}`;
}

export default function RemindersView() {
  const [state, setState] = useState<State | null>(null);
  const [emailOn, setEmailOn] = useState(false);
  const [waOn, setWaOn] = useState(false);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "danger"; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState<{ channel: string; status: string; detail?: string }[] | null>(null);

  useEffect(() => {
    void fetch("/api/reminders").then((r) => r.json()).then((j: State) => {
      setState(j);
      setEmailOn(j.contact.emailOn);
      setWaOn(j.contact.whatsappOn);
      setPhone(prettyPhone(j.contact.phone));
      setConsent(j.contact.emailOn || j.contact.whatsappOn);
    });
  }, []);

  async function save() {
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/reminders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "save", emailOn, whatsappOn: waOn, phone, consent }) });
    const j = await res.json();
    setSaving(false);
    if (!res.ok) return setMsg({ kind: "danger", text: j.error });
    setPhone(prettyPhone(j.contact.phone));
    setState((cur) => (cur ? { ...cur, contact: j.contact } : cur));
    const confirm = j.confirmation as { status: string; detail?: string } | null;
    setMsg({
      kind: confirm?.status === "error" ? "danger" : "ok",
      text: confirm?.status === "unconfirmed"
        ? `Saved. ${confirm.detail ?? "Check your inbox to confirm your email."}`
        : confirm?.status === "error"
          ? `Saved, but the confirmation email couldn't be sent (${confirm.detail ?? "error"}).`
          : j.contact.emailOn || j.contact.whatsappOn ? "Saved. Qadam will remind you when deadlines get close and when new matches appear." : "Saved. Reminders are off.",
    });
  }

  async function test() {
    setTesting(true);
    setResults(null);
    const res = await fetch("/api/reminders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "test" }) });
    const j = await res.json();
    setTesting(false);
    if (!res.ok) return setMsg({ kind: "danger", text: j.error });
    setResults(j.results);
  }

  const label = (i: Item) => (i.kind === "deadline" && i.daysLeft !== null ? (i.daysLeft === 1 ? "Closes tomorrow" : `${i.daysLeft} days left`) : i.kind === "hackathon" ? "New hackathon" : i.kind === "new" ? "New match" : "Top match");

  return (
    <main className="wrap reminders">
      <Link className="back" href="/feed">← Back to the feed</Link>
      <div className="kicker" style={{ marginTop: 16 }}>Reminders</div>
      <h1 className="display check-title">Never miss a deadline <em>again.</em></h1>
      <p className="lead-copy" style={{ maxWidth: 620 }}>Qadam messages you when a deadline is 7, 3 and 1 day away, when a new scholarship or hackathon fits you, and once a week with your best matches — in your language. Applications you mark as submitted stop reminding you.</p>

      <div className="rem-grid">
        <section className="panel rem-form">
          <label className="rem-row">
            <span className="rem-toggle"><input type="checkbox" checked={emailOn} onChange={(e) => setEmailOn(e.target.checked)} /><i /></span>
            <span><b>Email</b><small>{state?.contact.email ?? "…"}{state?.contact.emailOn && (state.contact.emailVerified ? " · confirmed ✓" : " · waiting for you to confirm")}</small></span>
          </label>
          <label className="rem-row" style={state && !state.channels.whatsapp ? { opacity: 0.55 } : undefined}>
            <span className="rem-toggle"><input type="checkbox" checked={waOn} disabled={Boolean(state && !state.channels.whatsapp)} onChange={(e) => setWaOn(e.target.checked)} /><i /></span>
            <span><b>WhatsApp</b><small>{state && !state.channels.whatsapp ? "Coming soon — use email for now" : "Your number, e.g. 0300 1234567"}</small></span>
          </label>
          <input className="rem-phone" inputMode="tel" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <label className="rem-consent">
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree that Qadam may email and/or WhatsApp me about opportunities and deadlines. I can stop anytime with one tap.</span>
          </label>
          <div className="rem-actions">
            <button className="btn primary" onClick={save} disabled={saving || !state}>{saving ? "Saving…" : "Save"}</button>
            <button className="btn" onClick={test} disabled={testing || !(state?.contact.emailOn || state?.contact.whatsappOn)}>{testing ? "Sending…" : "Send me a test now"}</button>
          </div>
          {msg && <div className={`banner ${msg.kind}`} style={{ marginTop: 12 }}>{msg.text}</div>}
          {results && (
            <ul className="rem-results">
              {results.map((r) => (
                <li key={r.channel} className={r.status}>
                  <b>{r.channel === "email" ? "Email" : "WhatsApp"}</b> — {r.status === "sent" ? "sent ✓ check your inbox" : r.status === "not_configured" ? (r.detail?.startsWith("Test account") ? "skipped (test account)" : "not switched on yet for this app") : r.status === "unconfirmed" ? (r.detail ?? "confirm your email first") : `couldn't send (${r.detail ?? "error"})`}
                </li>
              ))}
            </ul>
          )}
          {state && (!state.channels.email || !state.channels.whatsapp) && (
            <p className="small muted" style={{ marginTop: 12 }}>
              {!state.channels.email && "Email delivery switches on once the app's Brevo key is added. "}
              {!state.channels.whatsapp && "WhatsApp delivery switches on once the app's WhatsApp Business number is connected."} Your settings are saved either way.
            </p>
          )}
        </section>

        <section className="rem-preview">
          <div className="kicker">Your next reminder would look like this</div>
          {!state ? (
            <div className="prep-skeleton"><span /><span /></div>
          ) : !state.preview ? (
            <p className="muted">Nothing to remind you about yet — your feed has no open eligible opportunities.</p>
          ) : (
            <>
              <motion.div className="rem-email" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <div className="rem-email-subject">✉ {state.preview.subject}</div>
                {state.preview.items.map((i) => (
                  <a key={i.url} className="rem-item" href={i.url}>
                    <span className={`rem-item-label${i.kind === "deadline" ? " urgent" : ""}`}>{label(i)}</span>
                    <b>{i.title}</b>
                    <small>{i.org}{i.deadline ? ` · ${i.deadline}` : ""}</small>
                  </a>
                ))}
              </motion.div>
              <motion.div className="rem-wa" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                <div className="rem-wa-head">WhatsApp · Qadam</div>
                <div dir="auto" className={`rem-wa-bubble${isRtl(state.preview.line) ? " ur-text" : ""}`}>Assalam o alaikum {state.contact.name.split(" ")[0]}! {state.preview.line}</div>
              </motion.div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
