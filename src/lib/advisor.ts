import type { MatchResult, Profile } from "./types.ts";
import { titleTokens } from "./extractor.ts";

/**
 * Rules-based advisor used when Gemini is unavailable. It only states facts
 * that come from the student's own ranked matches, so it can never invent
 * a deadline or an eligibility claim.
 */
export function offlineAdvice(question: string, profile: Profile, matches: MatchResult[]): string {
  const q = question.toLowerCase();
  const eligible = matches.filter((m) => m.eligible && m.confirmed);
  const first = profile.name.split(" ")[0] || "there";
  if (eligible.length === 0) {
    return `I couldn't find an eligible match for your profile yet, ${first}. Update your profile (field, CGPA, skills) or press "Pull new" so the Scout agent sweeps the feeds again.`;
  }
  const line = (m: MatchResult) =>
    `• ${m.opportunity.title} (${m.opportunity.org}) — fit ${m.score}/100, ${m.daysLeft === null ? "deadline: see listing" : `closes in ${m.daysLeft} day${m.daysLeft === 1 ? "" : "s"}`}`;

  const asked = findOpportunity(q, eligible);
  if (asked) {
    const o = asked.opportunity;
    const why = asked.reasons.slice(0, 3).map((r) => `• ${r}`).join("\n");
    return [
      `${o.title} — ${o.org}`,
      `Fit ${asked.score}/100 · ${o.amount} · ${o.deadline ? `deadline ${o.deadline}` : "deadline not stated in the listing"}`,
      "",
      "Why it fits you:",
      why || "• Open eligibility",
      "",
      `Documents: ${o.documents.join(", ")}.`,
      `Open the pack in Qadam for a drafted statement, then submit on the official page: ${o.applyUrl}`,
    ].join("\n");
  }

  if (/deadline|soon|urgent|closing|first|priority|this week|this month/.test(q)) {
    const dated = eligible.filter((m) => m.daysLeft !== null).sort((a, b) => a.daysLeft! - b.daysLeft!).slice(0, 4);
    if (dated.length) return `Closest deadlines you're eligible for:\n${dated.map(line).join("\n")}\n\nStart with the first one — open its pack and the statement is already drafted.`;
  }
  if (/essay|statement|sop|motivation|write|draft/.test(q)) {
    const top = eligible[0];
    return [
      "A strong statement for these panels does three things:",
      "1. Opens with the essay question and answers it in the first two sentences.",
      `2. Uses one concrete, measured example — yours is: "${profile.achievements || "add an achievement in your profile"}".`,
      "3. Ends with what you'll do after the programme, tied to your goals.",
      "",
      `Your best-fit draft is ready in the pack for ${top.opportunity.title}. Read it aloud once and change anything that doesn't sound like you.`,
    ].join("\n");
  }
  if (/interview|rehears|practice|panel/.test(q)) {
    return `Open any opportunity and press "Practice with Qadam". You'll get six likely panel questions, can answer by voice in English or Urdu, and each answer is checked for a number, a real name and a result, plus one thing to improve. Good first pick: ${eligible[0].opportunity.title}.`;
  }
  if (/fully funded|funded|money|stipend|free/.test(q)) {
    const funded = eligible.filter((m) => /fully funded/i.test(m.opportunity.amount)).slice(0, 4);
    if (funded.length) return `Fully funded options that fit you:\n${funded.map(line).join("\n")}`;
  }
  const top = eligible.slice(0, 3);
  return `Your strongest matches right now, ${first}:\n${top.map(line).join("\n")}\n\nAsk me about any of them by name, the nearest deadlines, or how to write the statement.`;
}

function findOpportunity(q: string, matches: MatchResult[]): MatchResult | undefined {
  const qt = titleTokens(q);
  let best: { m: MatchResult; hits: number } | undefined;
  for (const m of matches) {
    let hits = 0;
    for (const t of titleTokens(m.opportunity.title)) if (t.length > 3 && qt.has(t)) hits += 1;
    if (hits > 0 && (!best || hits > best.hits)) best = { m, hits };
  }
  return best?.m;
}
