"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

function ago(iso: string | null) {
  if (!iso) return "never";
  const d = Date.now() - Date.parse(iso);
  const h = Math.floor(d / 36e5);
  if (h < 1) return `${Math.max(1, Math.floor(d / 6e4))} min ago`;
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

export default function FeedActions({
  freshToday,
  preparedCount,
  eligibleCount,
  lastRunAt,
  threshold,
}: {
  freshToday: number;
  preparedCount: number;
  eligibleCount: number;
  lastRunAt: string | null;
  threshold: number;
}) {
  const router = useRouter();
  const [pulling, setPulling] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function pull() {
    setPulling(true);
    try {
      const res = await fetch("/api/discover", { method: "POST" });
      const body = await res.json();
      if (body.ok) {
        setToast(
          body.newItems
            ? `Found ${body.newItems} new opportunit${body.newItems === 1 ? "y" : "ies"}`
            : body.errors?.length
              ? `No new items. Network: ${body.errors.length} feed(s) unreachable from here.`
              : "No new items yet. The agent will try again overnight.",
        );
        router.refresh();
      } else {
        setToast(body.error ?? "Discovery failed");
      }
    } catch (e) {
      setToast(String(e));
    } finally {
      setPulling(false);
      setTimeout(() => setToast(null), 4500);
    }
  }

  async function prepareAll() {
    setPreparing(true);
    try {
      const res = await fetch("/api/autoapply", { method: "POST" });
      const body = await res.json();
      setToast(
        body.prepared
          ? `Auto-prepared ${body.prepared} new application${body.prepared === 1 ? "" : "s"}. ${body.total} on queue.`
          : `No new packs to prepare. ${body.total ?? preparedCount} already on queue.`,
      );
      router.refresh();
    } catch (e) {
      setToast(String(e));
    } finally {
      setPreparing(false);
      setTimeout(() => setToast(null), 4500);
    }
  }

  return (
    <section className="agent-bar">
      <div className="agent-info">
        <div className="agent-dot" aria-hidden />
        <div>
          <div className="agent-title">Agent status · last pull {ago(lastRunAt)}</div>
          <div className="agent-sub">
            {freshToday > 0 ? <span className="hot">● {freshToday} new today</span> : <span className="muted">No fresh items in the last 28 hours</span>}
            {" · "}
            <span className="muted">{preparedCount} pack{preparedCount === 1 ? "" : "s"} on queue · fit threshold {threshold}</span>
          </div>
        </div>
      </div>
      <div className="agent-actions">
        <button className="btn" onClick={pull} disabled={pulling}>{pulling ? "Pulling…" : "Pull new ↓"}</button>
        <button className="btn primary" onClick={prepareAll} disabled={preparing || eligibleCount === 0}>
          {preparing ? "Preparing…" : `Auto-apply to ${eligibleCount} matches`}
        </button>
        <a className="btn" href="/api/autoapply?format=zip">Download all PDFs (.zip)</a>
      </div>
      {toast && <div className="agent-toast">{toast}</div>}
    </section>
  );
}
