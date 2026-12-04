import { kvGet, kvProbe, kvSet, storageBackend } from "./kv.ts";
import { readDiscovery, isStale } from "./discovery.ts";
import { SOURCES } from "./sources.ts";
import { geminiPing, geminiKey, SEARCH_STATUS_KEY, type SearchStatus } from "./gemini.ts";
import { usingDevSecret } from "./seal.ts";
import { emailConfigured, emailProvider, emailSender, whatsappConfigured } from "./notify.ts";

export type Status = "ok" | "warn" | "down";
export interface Check {
  id: string;
  label: string;
  status: Status;
  summary: string;
  detail?: string;
  fix?: string;
}
export interface HealthReport {
  status: Status;
  at: string;
  version: string | null;
  checks: Check[];
  sources: { name: string; ok: boolean | null; kept: number; ms: number | null; error?: string }[];
  lastSweep: { at: string; ageMinutes: number; found: number; kept: number; items: number; trigger?: string } | null;
}

const g = globalThis as typeof globalThis & { __qadamPing?: { at: number; value: Awaited<ReturnType<typeof geminiPing>> } };

/** Gemini is pinged at most every 5 minutes so the health page can't burn the free quota. */
/** True when Gemini is configured AND answering (checked at most every 5 minutes). */
export async function geminiUsable(): Promise<boolean> {
  if (!geminiKey()) return false;
  return (await cachedPing(false)).ok;
}

type Ping = { at: number; value: Awaited<ReturnType<typeof geminiPing>> };
const PING_KEY = "health:gemini-ping";

/**
 * A real Gemini call, shared by every instance through storage. A good answer is trusted
 * for 5 minutes; a failure only for 30 s, so one blip doesn't switch Gemini off. A forced
 * re-check happens at most once a minute, whoever asks.
 */
export async function cachedPing(force: boolean) {
  const now = Date.now();
  const shared = (await kvGet<Ping>(PING_KEY)) ?? g.__qadamPing ?? null;
  const ttl = force ? 60_000 : shared?.value.ok ? 5 * 60_000 : 30_000;
  if (shared && now - shared.at < ttl) return shared.value;
  const value = await geminiPing();
  g.__qadamPing = { at: now, value };
  await kvSet(PING_KEY, g.__qadamPing, 5 * 60);
  return value;
}

export async function healthReport(opts: { forceGemini?: boolean } = {}): Promise<HealthReport> {
  const now = new Date();
  const [probe, discovery, ping] = await Promise.all([kvProbe(), readDiscovery(), geminiKey() ? cachedPing(Boolean(opts.forceGemini)) : Promise.resolve(null)]);
  const checks: Check[] = [];

  const backend = storageBackend();
  checks.push({
    id: "storage",
    label: "Storage",
    status: !probe.ok ? "down" : backend === "upstash" ? "ok" : process.env.VERCEL ? "warn" : "ok",
    summary: backend === "upstash" ? "Vercel KV / Upstash — shared and durable" : backend === "tmp" ? "Serverless /tmp — per instance" : "Local ./data folder",
    detail: probe.ok ? "Write → read round trip succeeded." : `Round trip failed${probe.error ? `: ${probe.error}` : ""}.`,
    fix: backend === "tmp" ? "Add Vercel KV (Storage → Upstash Redis) so feeds, queues and drafts persist across instances. Profiles already persist in signed cookies." : undefined,
  });

  const last = discovery.runs[0];
  const sourceStatus = SOURCES.map((s) => {
    const r = last?.sources?.find((x) => x.id === s.id);
    return { name: s.name, ok: r ? r.ok : null, kept: r?.kept ?? 0, ms: r?.ms ?? null, error: r?.error };
  });
  const up = sourceStatus.filter((s) => s.ok).length;
  const ageMinutes = last ? Math.round((now.getTime() - Date.parse(last.at)) / 60_000) : -1;
  checks.push({
    id: "discovery",
    label: "Discovery (Scout)",
    status: !last ? "warn" : up === 0 ? "down" : up < SOURCES.length || isStale(discovery, now, 26 * 3_600_000) ? "warn" : "ok",
    summary: last ? `${discovery.items.length} live listings · ${up}/${SOURCES.length} sources up · last sweep ${ageMinutes < 60 ? `${ageMinutes} min` : `${Math.round(ageMinutes / 60)} h`} ago` : "No sweep has run yet",
    detail: last ? `Last run (${last.trigger ?? "manual"}) scanned ${last.scanned ?? "?"} items and kept ${last.kept ?? last.found} in ${last.ms ?? "?"} ms.` : undefined,
    fix: !last || up === 0 ? "Open the feed or press “Pull new”; the feed also refreshes itself when the last sweep is over 6 hours old." : undefined,
  });

  if (!ping) {
    checks.push({ id: "gemini", label: "Gemini", status: "warn", summary: "No GEMINI_API_KEY — chat and drafts use the offline advisor and template", fix: "Create a key at aistudio.google.com and add GEMINI_API_KEY in Vercel → Settings → Environment Variables, then redeploy." });
  } else {
    checks.push({
      id: "gemini",
      label: "Gemini",
      status: ping.ok ? "ok" : "down",
      summary: ping.ok ? `Responding · ${ping.model} · ${ping.latencyMs} ms` : "Key set but Gemini is refusing requests",
      detail: ping.ok ? undefined : `${ping.error}${ping.tried?.length ? ` · tried ${ping.tried.join(", ")}` : ""}`,
      fix: ping.ok ? undefined : geminiFix(ping.error ?? "", ping.code),
    });
  }


  if (ping) {
    const search = await kvGet<SearchStatus>(SEARCH_STATUS_KEY).catch(() => null);
    checks.push({
      id: "search",
      label: "Google Search (fact-checker)",
      status: search?.ok ? "ok" : "warn",
      summary: !search ? "Not used yet: runs when a post is fact-checked" : search.ok ? `Working · ${search.model} · ${search.sources} sources · ${search.at.slice(0, 16).replace("T", " ")} UTC` : `Last search failed (${search.at.slice(0, 16).replace("T", " ")} UTC); fact-checks use the other checks`,
      detail: search && !search.ok ? search.error : undefined,
      fix: search && !search.ok ? "Usually the free daily quota for Google Search grounding. It resets every day; enabling billing on the Gemini API key's Google Cloud project removes the limit." : undefined,
    });
  }

  const google = Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
  checks.push({
    id: "google",
    label: "Google sign-in",
    status: google ? "ok" : "warn",
    summary: google ? "OAuth client configured" : "Not configured — email sign-in still works",
    fix: google ? undefined : "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and register <your domain>/api/auth/google/callback as a redirect URI.",
  });

  checks.push({
    id: "email",
    label: "Email reminders",
    status: emailConfigured() ? "ok" : "warn",
    summary: emailConfigured() ? `${emailProvider() === "smtp" ? `SMTP (${process.env.SMTP_HOST})` : "Brevo"} configured · from ${emailSender()}` : "Not configured — students can opt in, but no emails are sent yet",
    fix: emailConfigured() ? undefined : "Either set SMTP_HOST=smtp.gmail.com, SMTP_PORT=587, SMTP_EMAIL and SMTP_APP_PASSWORD (a Gmail app password), or create a free Brevo account and set BREVO_API_KEY and REMINDER_FROM_EMAIL in Vercel.",
  });
  checks.push({
    id: "whatsapp",
    label: "WhatsApp reminders",
    status: whatsappConfigured() ? "ok" : "warn",
    summary: whatsappConfigured() ? `WhatsApp Cloud API configured${process.env.WHATSAPP_TEMPLATE ? ` · template ${process.env.WHATSAPP_TEMPLATE}` : " · no template (24 h window only)"}` : "Not configured",
    fix: whatsappConfigured() ? (process.env.WHATSAPP_TEMPLATE ? undefined : "Create an approved message template and set WHATSAPP_TEMPLATE so reminders can start conversations.") : "Set up Meta WhatsApp Cloud API, then add WHATSAPP_TOKEN and WHATSAPP_PHONE_ID (and WHATSAPP_TEMPLATE) in Vercel.",
  });

  const devSecret = usingDevSecret();
  checks.push({
    id: "secret",
    label: "Cookie signing",
    status: devSecret && process.env.VERCEL ? "warn" : "ok",
    summary: devSecret ? "Using the built-in development secret" : "Signed with a private secret",
    fix: devSecret ? "Set AUTH_SECRET to a long random string (e.g. `openssl rand -base64 32`) in Vercel." : undefined,
  });

  checks.push({
    id: "cron",
    label: "Daily cron",
    status: process.env.CRON_SECRET?.trim() || !process.env.VERCEL ? "ok" : "warn",
    summary: process.env.CRON_SECRET?.trim() ? "06:00 UTC sweep, protected by CRON_SECRET" : "06:00 UTC sweep, unauthenticated",
    fix: process.env.CRON_SECRET?.trim() ? undefined : "Set CRON_SECRET in Vercel so only the scheduler can trigger /api/cron.",
  });

  const status: Status = checks.some((c) => c.status === "down") ? "down" : checks.some((c) => c.status === "warn") ? "warn" : "ok";
  return {
    status,
    at: now.toISOString(),
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    checks,
    sources: sourceStatus,
    lastSweep: last ? { at: last.at, ageMinutes, found: last.found, kept: last.kept ?? last.found, items: discovery.items.length, trigger: last.trigger } : null,
  };
}

function geminiFix(error: string, code?: string): string {
  if (/are blocked|API_KEY_SERVICE_BLOCKED|API_KEY_HTTP_REFERRER_BLOCKED|API_KEY_IP_ADDRESS_BLOCKED/i.test(`${code} ${error}`)) return "This key has restrictions that block Gemini. Easiest fix: create a new key at aistudio.google.com/apikey and paste it into Vercel. Or in Google Cloud Console → Credentials → this key → set API restrictions to allow “Generative Language API” and Application restrictions to None.";
  if (/API_KEY_INVALID|not valid/i.test(`${code} ${error}`)) return "The key is wrong or has stray spaces/quotes. Re-copy it from aistudio.google.com into Vercel and redeploy.";
  if (/SERVICE_DISABLED|has not been used|disabled/i.test(`${code} ${error}`)) return "Enable the Generative Language API for the key's Google Cloud project, or create the key from AI Studio.";
  if (/429|quota|RESOURCE_EXHAUSTED/i.test(`${code} ${error}`)) return "Free-tier limit reached (it allows only about 20 requests a day per model). Turn on billing for the Gemini API key's Google Cloud project to remove the limit; meanwhile Qadam falls back to its offline advisor.";
  if (/location|region|FAILED_PRECONDITION/i.test(`${code} ${error}`)) return "Gemini isn't available for this key's region/project. Create the key in a supported region or enable billing.";
  return "Check the raw error below. Qadam keeps working on the offline advisor and template until Gemini responds.";
}
