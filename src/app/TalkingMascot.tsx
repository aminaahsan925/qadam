"use client";

import { useEffect, useRef, useState } from "react";
import { isSpeaking, mouthLevel, stopSpeaking } from "./voice";

/**
 * Whenever Qadam talks, its knitted buddy pops up in the corner and moves its
 * mouth with the voice (driven by the clip's real loudness), then slips away.
 * The puppet is the same picture twice: the head above the upper lip hinges at
 * the back of the mouth, like a real sock puppet.
 */
export default function TalkingMascot() {
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const top = useRef<HTMLSpanElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onVoice = (e: Event) => {
      const on = (e as CustomEvent<boolean>).detail;
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (on) {
        setLeaving(false);
        setShown(true);
      } else {
        // Short pauses between sentences shouldn't make it vanish and reappear.
        hideTimer.current = setTimeout(() => {
          if (isSpeaking()) return;
          setLeaving(true);
          hideTimer.current = setTimeout(() => setShown(false), 380);
        }, 600);
      }
    };
    window.addEventListener("qadam:voice", onVoice);
    return () => window.removeEventListener("qadam:voice", onVoice);
  }, []);

  useEffect(() => {
    if (!shown) return;
    let raf = 0;
    let open = 0;
    const tick = (now: number) => {
      const target = mouthLevel(now);
      // Open quickly, close a little slower: reads as speech, not flicker.
      open += (target - open) * (target > open ? 0.55 : 0.3);
      if (top.current) top.current.style.transform = `rotate(${(open - 1) * 12}deg)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown]);

  if (!shown) return null;
  return (
    <button type="button" className={`talker${leaving ? " out" : ""}`} onClick={stopSpeaking} aria-label="Qadam is speaking. Tap to stop.">
      <span className="talker-glow" aria-hidden />
      <span className="talker-puppet" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="talker-jaw" src="/qadmi-bust.webp" alt="" draggable={false} />
        <span className="talker-head" ref={top}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/qadmi-bust.webp" alt="" draggable={false} />
        </span>
      </span>
      <span className="talker-tag">
        <span className="talker-bars" aria-hidden><i /><i /><i /></span>
        Qadam is speaking
      </span>
    </button>
  );
}
