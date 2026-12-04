"use client";
import { useState } from "react";
import { forgetOfflinePages } from "@/lib/offline";

/** Download or delete everything Qadam keeps about the student. */
export default function YourData({ email }: { email: string }) {
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/account", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirmEmail: typed }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(j.error ?? "That didn't work. Try again.");
    await forgetOfflinePages();
    window.location.href = "/?deleted=1";
  }

  return (
    <section className="your-data" aria-labelledby="your-data-h">
      <h2 id="your-data-h">Your data</h2>
      <p className="muted">
        Qadam keeps your profile, reminder settings and application list. See the <a href="/privacy">privacy policy</a> for exactly what and why.
      </p>
      <div className="your-data-actions">
        <a className="btn sm" href="/api/account" download>Download my data</a>
        {!confirming && <button className="btn sm ghost danger-text" onClick={() => setConfirming(true)}>Delete my account</button>}
      </div>
      {confirming && (
        <div className="delete-confirm">
          <p>This deletes your profile, reminders and application list, and signs you out on every device. It can&apos;t be undone.</p>
          <label>
            Type <b>{email}</b> to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          {error && <div className="banner danger" role="alert">{error}</div>}
          <div className="your-data-actions">
            <button className="btn sm accent" disabled={busy || typed.trim().toLowerCase() !== email} onClick={remove}>{busy ? "Deleting…" : "Delete everything"}</button>
            <button className="btn sm ghost" onClick={() => { setConfirming(false); setTyped(""); setError(null); }}>Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
}
