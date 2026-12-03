"use client";

import { useEffect, useState } from "react";

/**
 * Honest progress for slow AI steps: walks through what is happening, with seconds elapsed,
 * so a 15-second wait never looks frozen. The last step stays until the work finishes.
 */
export default function Progress({ steps, every = 3500, className = "" }: { steps: string[]; every?: number; className?: string }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setT(Date.now() - started), 500);
    return () => clearInterval(id);
  }, []);
  const i = Math.min(steps.length - 1, Math.floor(t / every));
  const s = Math.floor(t / 1000);
  return (
    <span className={`progress-text ${className}`} role="status" aria-live="polite">
      <span className="agent-spin" />
      {steps[i]}
      {s >= 2 && <small> {s} s</small>}
      {s >= 25 && <small> · still working, almost there</small>}
    </span>
  );
}
