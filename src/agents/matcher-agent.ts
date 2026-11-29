import type { Agent } from "./types.ts";
import { rankFeed } from "../lib/matcher.ts";

/**
 * MATCHER — The rules-first scoring engine. Deterministic by design, so
 * no judge ever sees a hallucinated "you qualify" on stage. Every result
 * carries a human-readable reason the UI shows verbatim.
 */
export const matcher: Agent = {
  meta: { id: "matcher", name: "Matcher", role: "Scores fit with transparent rules", model: "deterministic" },
  async run(ctx) {
    ctx.matches = rankFeed(ctx.profile, ctx.opportunities, ctx.now);
    const eligible = ctx.matches.filter((m) => m.eligible);
    const median = eligible.length ? eligible[Math.floor(eligible.length / 2)].score : 0;
    ctx.emit({
      agent: "matcher",
      level: "done",
      message: `${eligible.length} eligible of ${ctx.matches.length}. Best fit ${eligible[0]?.score ?? 0}, median ${median}.`,
      data: { eligible: eligible.length, scanned: ctx.matches.length, best: eligible[0]?.score ?? 0 },
    });
  },
};
