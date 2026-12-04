import type { Agent } from "./types.ts";

/**
 * STRATEGIST — Picks which matches the crew should draft today. Combines
 * fit score and deadline urgency: a 70-fit opportunity closing in a week
 * beats an 85-fit on a rolling cycle.
 */
export const strategist: Agent = {
  meta: { id: "strategist", name: "Strategist", role: "Prioritises fit × urgency", model: "deterministic" },
  async run(ctx) {
    const eligible = ctx.matches.filter((m) => m.eligible && m.confirmed);
    const urgency = (m: typeof eligible[number]) => {
      if (m.daysLeft === null) return 0;
      if (m.daysLeft <= 7) return 20;
      if (m.daysLeft <= 14) return 12;
      if (m.daysLeft <= 30) return 6;
      return 0;
    };
    ctx.priority = [...eligible].sort((a, b) => urgency(b) + b.score - urgency(a) - a.score).slice(0, 5);
    ctx.emit({
      agent: "strategist",
      level: "done",
      message: `Queued top ${ctx.priority.length} to draft: ${ctx.priority.map((p) => p.opportunity.title.slice(0, 32)).join(" · ")}.`,
      data: { queued: ctx.priority.map((p) => ({ id: p.opportunity.id, score: p.score, daysLeft: p.daysLeft })) },
    });
  },
};
