"use client";
import { MotionConfig } from "motion/react";

/** Honour the phone's "reduce motion" setting for every Framer Motion animation (CSS ones already do). */
export default function Motion({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
