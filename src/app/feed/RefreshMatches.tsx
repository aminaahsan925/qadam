"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * One button for the whole sweep: pull the feeds, re-match, re-prioritise and prepare
 * plans. Shows the latest step as a single line instead of a modal.
 */
export default function RefreshMatches() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setLine("Starting…");
    try {
      const res = await fetch("/api/agents/run", { method: "POST" });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `Couldn't refresh (HTTP ${res.status}).`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 2);
          if (!block.startsWith("data:")) continue;
          const j = JSON.parse(block.slice(5).trim());
          if (j.type === "event") setLine(j.ev.message);
          else if (j.type === "error") setLine(`Stopped: ${j.error}`);
          else if (j.type === "done") {
            const s = j.summary;
            setLine(`${s.matches} matches from ${s.scanned} listings · ${s.prepared} plans ready`);
            router.refresh();
          }
        }
      }
    } catch (e) {
      setLine((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <>
      <button className="btn primary" onClick={run} disabled={busy}>{busy ? "Refreshing…" : "↻ Refresh my matches"}</button>
      {line && <p className="small muted refresh-line" role="status">{line}</p>}
    </>
  );
}
