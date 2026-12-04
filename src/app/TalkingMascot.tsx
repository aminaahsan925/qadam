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
  const jaw = useRef<HTMLImageElement>(null);
  const body = useRef<HTMLSpanElement>(null);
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
    let bob = 0;
    const tick = (now: number) => {
      // Exaggerate quiet syllables a little: puppets flap, they don't murmur.
      const target = Math.pow(Math.min(1, mouthLevel(now) * 1.15), 0.7);
      // Snap open, snap shut: a hand inside a sock, not a slow fade.
      open += (target - open) * (target > open ? 0.75 : 0.5);
      bob += (open - bob) * 0.18;
      // Hand-puppet action: the head lifts and tips back, the jaw drops — eyes stay steady.
      if (top.current) top.current.style.transform = `translateY(${-open * 2}%) rotate(${-11 + open * 11.5}deg)`;
      if (jaw.current) jaw.current.style.transform = `translateY(${open * 2.5}%) rotate(${-open * 1.5}deg)`;
      // The whole puppet bounces and leans into each word.
      if (body.current) body.current.style.transform = `translateY(${-bob * 7}%) rotate(${Math.sin(now / 260) * 3 * bob - 2 * bob}deg) scale(${1 + bob * 0.04}, ${1 - bob * 0.03 + open * 0.05})`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shown]);

  if (!shown) return null;
  return (
    <button type="button" className={`talker${leaving ? " out" : ""}`} onClick={stopSpeaking} aria-label="Qadam is speaking. Tap to stop.">
      <span className="talker-glow" aria-hidden />
      <span className="talker-puppet" aria-hidden ref={body}>
        <span className="talker-mouth" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="talker-jaw" ref={jaw} src="/qadmi-bust.webp" alt="" draggable={false} />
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
