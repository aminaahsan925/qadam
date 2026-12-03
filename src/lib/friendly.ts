/**
 * Students never see backend errors. Anything that mentions the model, JSON, HTTP, quotas or keys
 * becomes one calm sentence; our own plain-language messages ("Sign in first.") pass through.
 */
export const TRY_AGAIN = "Qadam is having trouble right now. Please try again in a moment.";

const TECHNICAL = /gemini|model|json|schema|quota|rate.?limit|api.?key|http \d|status \d|fetch failed|network|econn|etimedout|timeout|timed out|abort|unexpected token|undefined|null|stack|internal|5\d\d|4\d\d|token|grounding|openai|google/i;

export function friendlyError(raw: unknown): string {
  const msg = typeof raw === "string" ? raw : raw instanceof Error ? raw.message : "";
  if (!msg.trim() || TECHNICAL.test(msg)) return TRY_AGAIN;
  return msg.length > 160 ? TRY_AGAIN : msg;
}

/** For investigation step details shown to students: keep them human. */
export function friendlyDetail(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  if (/HTTP (404|410)/.test(raw)) return "Page not found";
  if (/HTTP \d{3}/.test(raw)) return "The page didn't open";
  return TECHNICAL.test(raw) ? "Couldn't complete this check" : raw;
}
