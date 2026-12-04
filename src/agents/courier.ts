import type { Agent } from "./types.ts";
import { buildPack } from "../lib/drafter.ts";
import { packToPdf } from "../lib/documents.ts";

/**
 * COURIER — Assembles each prepared plan into a formal application pack (PDF), ready on the
 * opportunity page. Qadam never submits: the student applies on the official site.
 */
export const courier: Agent = {
  meta: { id: "courier", name: "Courier", role: "Assembles each plan into a PDF pack", model: "deterministic" },
  async run(ctx) {
    let packs = 0;
    let bytes = 0;
    for (const draft of ctx.drafts) {
      const m = ctx.priority.find((p) => p.opportunity.id === draft.id);
      if (!m) continue;
      const pdf = await packToPdf(buildPack(ctx.profile, m.opportunity, ctx.now, draft.statement, draft.model));
      packs += 1;
      bytes += pdf.byteLength;
      ctx.emit({ agent: "courier", level: "progress", message: `${m.opportunity.title.slice(0, 60)} · PDF pack · ${(pdf.byteLength / 1024).toFixed(1)} KB`, data: { id: m.opportunity.id } });
    }
    ctx.emit({
      agent: "courier",
      level: "done",
      message: `${packs} PDF pack${packs === 1 ? "" : "s"} ready on the opportunity pages · ${(bytes / 1024).toFixed(1)} KB · you submit on the official sites`,
      data: { packs, kb: Math.round(bytes / 102.4) / 10 },
    });
  },
};
