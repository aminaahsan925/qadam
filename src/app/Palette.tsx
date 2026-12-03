"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

interface Row {
  id: string;
  title: string;
  org: string;
  type: string;
  score?: number;
  action: () => void;
  kind: "match" | "action";
  shortcut?: string;
}

export default function Palette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cursor, setCursor] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((v) => !v);
      }
      if (e.key === "/" && !isTypingInField(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const res = await fetch("/api/feed");
      const j = await res.json();
      const matchRows: Row[] = j.feed.filter((m: any) => m.eligible).slice(0, 25).map((m: any) => ({
        id: m.opportunity.id,
        title: m.opportunity.title,
        org: m.opportunity.org,
        type: m.opportunity.type,
        score: m.score,
        kind: "match" as const,
        action: () => {
          router.push(`/opportunity/${m.opportunity.id}`);
          setOpen(false);
        },
      }));
      const actionRows: Row[] = [
        { id: "pull", title: "Pull new opportunities now", org: "Agent · discovery", type: "action", kind: "action", action: async () => { await fetch("/api/discover", { method: "POST" }); router.refresh(); setOpen(false); } },
        { id: "autoapply", title: "Add my strong matches to My applications", org: "Agent · applications", type: "action", kind: "action", action: async () => { await fetch("/api/autoapply", { method: "POST" }); setOpen(false); router.push("/applications"); } },
        { id: "zip", title: "Download all prepared packs (.zip)", org: "Agent · export", type: "action", kind: "action", action: () => { window.location.href = "/api/autoapply?format=zip"; setOpen(false); } },
        { id: "profile", title: "Edit your profile", org: "Navigate", type: "action", kind: "action", action: () => { router.push("/profile"); setOpen(false); } },
        { id: "feed", title: "Open the feed", org: "Navigate", type: "action", kind: "action", action: () => { router.push("/"); setOpen(false); } },
      ];
      setRows([...matchRows, ...actionRows]);
      setTimeout(() => inputRef.current?.focus(), 30);
    })();
  }, [open, router]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rows;
    return rows.filter((r) => `${r.title} ${r.org} ${r.type}`.toLowerCase().includes(t));
  }, [rows, q]);

  useEffect(() => {
    setCursor(0);
  }, [q]);

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setCursor((c) => Math.min(c + 1, filtered.length - 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setCursor((c) => Math.max(c - 1, 0));
    }
    if (e.key === "Enter" && filtered[cursor]) {
      e.preventDefault();
      filtered[cursor].action();
    }
  }

  const matches = filtered.filter((r) => r.kind === "match");
  const actions = filtered.filter((r) => r.kind === "action");

  return (
    <>
      <button className="search-pill" onClick={() => setOpen(true)} aria-label="Open command palette">
        <span>Search matches or run the agent…</span>
        <kbd>⌘ K</kbd>
      </button>
      {open && (
        <div className="palette-scrim" onClick={() => setOpen(false)}>
          <div className="palette" onClick={(e) => e.stopPropagation()}>
            <input
              ref={inputRef}
              value={q}
              placeholder="Jump to an opportunity, or run an agent action…"
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKeyDown}
            />
            <div className="palette-list">
              {matches.length > 0 && <div className="palette-section">Matches</div>}
              {matches.map((r, i) => (
                <div
                  key={r.id}
                  className={`palette-item ${filtered.indexOf(r) === cursor ? "active" : ""}`}
                  onMouseEnter={() => setCursor(filtered.indexOf(r))}
                  onClick={r.action}
                >
                  <div>
                    <div>{r.title}</div>
                    <div className="sub">{r.org}</div>
                  </div>
                  <div className="right">Fit {r.score}</div>
                </div>
              ))}
              {actions.length > 0 && <div className="palette-section">Agent</div>}
              {actions.map((r, i) => (
                <div
                  key={r.id}
                  className={`palette-item ${filtered.indexOf(r) === cursor ? "active" : ""}`}
                  onMouseEnter={() => setCursor(filtered.indexOf(r))}
                  onClick={r.action}
                >
                  <div>
                    <div>{r.title}</div>
                    <div className="sub">{r.org}</div>
                  </div>
                  <div className="right">↵</div>
                </div>
              ))}
              {filtered.length === 0 && <div className="palette-item"><div className="muted">No results. Try “scholarship”, “Pakistan”, or “apply”.</div></div>}
            </div>
            <div className="palette-foot">
              <span><kbd>↑</kbd> <kbd>↓</kbd> navigate</span>
              <span><kbd>↵</kbd> select</span>
              <span><kbd>Esc</kbd> close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function isTypingInField(t: EventTarget | null) {
  const el = t as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || el.isContentEditable;
}
