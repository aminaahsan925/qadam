import type { Profile } from "./types.ts";
import { normalizeRegion } from "./regions.ts";

/** Optional eligibility details: anything malformed is dropped, never an error. */
export function optionalDetails(p: Record<string, unknown>): Pick<Profile, "birthYear" | "gender" | "domicile" | "englishTest"> {
  const out: Pick<Profile, "birthYear" | "gender" | "domicile" | "englishTest"> = {};
  const by = Number(p.birthYear);
  if (p.birthYear !== undefined && p.birthYear !== "" && Number.isInteger(by) && by >= 1950 && by <= new Date().getUTCFullYear() - 12) out.birthYear = by;
  const g = (["female", "male", "other"] as const).find((x) => x === p.gender);
  if (g) out.gender = g;
  const d = typeof p.domicile === "string" ? normalizeRegion(p.domicile) : undefined;
  if (d) out.domicile = d;
  const t = p.englishTest as { kind?: unknown; score?: unknown } | undefined;
  const kind = (["ielts", "toefl", "duolingo", "moi"] as const).find((k) => k === t?.kind);
  if (kind) {
    const score = Number(t?.score);
    const max = { ielts: 9, toefl: 120, duolingo: 160, moi: 0 }[kind];
    out.englishTest = kind !== "moi" && t?.score !== undefined && t?.score !== "" && Number.isFinite(score) && score > 0 && score <= max ? { kind, score } : { kind };
  }
  return out;
}
