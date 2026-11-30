import type { Agent } from "./types.ts";
import { buildPack } from "../lib/drafter.ts";
import { packToPdf } from "../lib/documents.ts";
import JSZip from "jszip";

/**
 * COURIER — Assembles each draft into a formal application pack (PDF)
 * and bundles everything into one zip the student can hand off. Also
 * generates the per-opportunity Gmail Compose URL for one-click sharing.
 */
export const courier: Agent = {
  meta: { id: "courier", name: "Courier", role: "Packs each draft into a PDF and one zip", model: "deterministic" },
  async run(ctx) {
    const zip = new JSZip();
    const index: string[] = ["# Qadam auto-prepared applications", `Prepared ${ctx.drafts.length} on ${ctx.now.toISOString().slice(0, 10)}`, ""];
    let bytesTotal = 0;
    for (const draft of ctx.drafts) {
      const m = ctx.priority.find((p) => p.opportunity.id === draft.id);
      if (!m) continue;
      const pack = buildPack(ctx.profile, m.opportunity, ctx.now, draft.statement, draft.model);
      const pdf = await packToPdf(pack);
      bytesTotal += pdf.byteLength;
      zip.file(`${draft.id.replace(/[^a-z0-9-_]+/gi, "_")}.pdf`, pdf);
      index.push(`- **${m.opportunity.title}** — ${m.opportunity.org}`);
      index.push(`  Deadline ${m.opportunity.deadline ?? "see listing"} · Fit ${m.score}/100 · drafted by ${draft.model}`);
      index.push(`  Submit: ${m.opportunity.applyUrl}`);
      index.push("");
    }
    zip.file("README.md", index.join("\n"));
    ctx.zipBytes = await zip.generateAsync({ type: "uint8array" });
    ctx.emit({
      agent: "courier",
      level: "done",
      message: `Zip ready · ${ctx.drafts.length} PDF${ctx.drafts.length === 1 ? "" : "s"} · ${(ctx.zipBytes.byteLength / 1024).toFixed(1)} KB`,
      data: { files: ctx.drafts.length, kb: Math.round(ctx.zipBytes.byteLength / 102.4) / 10 },
    });
  },
};
