import Link from "next/link";
import { geminiPing } from "@/lib/gemini";

export const dynamic = "force-dynamic";

export default async function HealthPage() {
  const ping = await geminiPing();
  return (
    <main className="wrap" style={{ maxWidth: 720 }}>
      <Link className="back" href="/">← Home</Link>
      <h1 className="display" style={{ fontSize: 44, marginBottom: 20 }}>Gemini · diagnostic</h1>
      <div className={`banner ${ping.ok ? "ok" : "danger"}`}>
        <strong>{ping.ok ? "Gemini is reachable." : "Gemini is not responding."}</strong>
        {ping.model && <> &nbsp;Model: <code>{ping.model}</code></>}
      </div>
      <div className="panel" style={{ marginTop: 18 }}>
        <h3 style={{ marginBottom: 10 }}>What this page checks</h3>
        <ul className="reasons">
          <li><b>GEMINI_API_KEY set on the server?</b> {ping.keySet ? "Yes" : "No — add it in Vercel → Settings → Environment Variables."}</li>
          <li><b>Gemini responded successfully?</b> {ping.ok ? "Yes" : "No — see the raw error below."}</li>
        </ul>
        {ping.error && (
          <pre style={{ marginTop: 16, padding: 14, background: "var(--paper)", border: "1px solid var(--line)", borderRadius: 10, overflow: "auto", fontSize: 12.5, color: "var(--ink-2)", whiteSpace: "pre-wrap" }}>
            {ping.error}
          </pre>
        )}
      </div>
      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginBottom: 10 }}>Common fixes</h3>
        <ol className="reasons" style={{ listStyle: "decimal", paddingLeft: 20 }}>
          <li><b>HTTP 400 — API key not valid</b>: the key was typed wrong, or has trailing spaces. Remove the variable in Vercel, create a fresh key at <a href="https://ai.google.dev" target="_blank" rel="noreferrer">ai.google.dev</a>, and paste it back without spaces.</li>
          <li><b>HTTP 403 — SERVICE_DISABLED</b>: Generative Language API is turned off for the Google Cloud project behind the key. Open the key in Google AI Studio, select a project that has the API enabled, or create an unrestricted key.</li>
          <li><b>HTTP 404 — Model not found</b>: your key doesn't see <code>gemini-2.0-flash</code>. Qadam already falls back to <code>gemini-1.5-flash</code>. If both 404, the key is region-locked.</li>
          <li><b>HTTP 429 — Quota</b>: the free tier is 15 requests/minute. Wait a moment and reload.</li>
        </ol>
      </div>
    </main>
  );
}
