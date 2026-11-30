import type { Source } from "./sources.ts";

export interface RssItem {
  title: string;
  link: string;
  /** Short teaser (description / summary), plain text. */
  description: string;
  /** Full post body (content:encoded / content), plain text. Deadlines usually live here. */
  content: string;
  pubDate: string;
  categories: string[];
  sourceId: string;
  sourceName: string;
}

export type FeedErrorKind = "timeout" | "http" | "network" | "not-feed";

export class FeedError extends Error {
  kind: FeedErrorKind;
  status?: number;
  constructor(kind: FeedErrorKind, message: string, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

const HEADERS = {
  "user-agent": "Mozilla/5.0 (compatible; QadamBot/1.0; +https://github.com/aminaahsan925/road-to-khamyabi)",
  accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5",
  "accept-language": "en-PK,en;q=0.9",
};

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/** CDATA → entities → tags → entities again (feeds often double-encode HTML) → whitespace. */
export function toPlainText(raw: string): string {
  const noCdata = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  const once = decodeEntities(noCdata).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ");
  return decodeEntities(once).replace(/\s+/g, " ").trim();
}

function inner(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i");
  return re.exec(block)?.[1] ?? "";
}

function allInner(xml: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push(m[1]);
  return out;
}

function linkOf(block: string): string {
  const text = toPlainText(inner(block, "link"));
  if (/^https?:\/\//.test(text)) return text;
  const alt = /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(block) ?? /<link[^>]*href=["']([^"']+)["']/i.exec(block);
  if (alt) return decodeEntities(alt[1]);
  const guid = toPlainText(inner(block, "guid") || inner(block, "id"));
  return /^https?:\/\//.test(guid) ? guid : "";
}

/** Parse RSS 2.0, RSS 1.0 (RDF) or Atom into plain-text items. */
export function parseFeed(xml: string, source: Pick<Source, "id" | "name">, limit = 25): RssItem[] {
  const head = xml.slice(0, 2000).toLowerCase();
  if (!/<rss|<feed|<rdf:rdf/.test(head)) {
    throw new FeedError("not-feed", /<html/.test(head) ? "returned an HTML page, not a feed (likely a bot wall)" : "response is not RSS or Atom");
  }
  const items = allInner(xml, "item");
  const blocks = items.length ? items : allInner(xml, "entry");
  return blocks.slice(0, limit).map((block) => ({
    title: toPlainText(inner(block, "title")),
    link: linkOf(block),
    description: toPlainText(inner(block, "description") || inner(block, "summary")).slice(0, 600),
    content: toPlainText(inner(block, "content:encoded") || inner(block, "content")).slice(0, 6000),
    pubDate: toPlainText(inner(block, "pubDate") || inner(block, "published") || inner(block, "updated") || inner(block, "dc:date")),
    categories: allInner(block, "category").map(toPlainText).filter(Boolean),
    sourceId: source.id,
    sourceName: source.name,
  })).filter((it) => it.title && it.link);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchOnce(source: Source, timeoutMs: number, fetchImpl: typeof fetch): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(source.url, { signal: ctrl.signal, headers: HEADERS, redirect: "follow", cache: "no-store" });
    if (!res.ok) throw new FeedError("http", `HTTP ${res.status}`, res.status);
    return await res.text();
  } catch (e) {
    if (e instanceof FeedError) throw e;
    if ((e as Error).name === "AbortError") throw new FeedError("timeout", `timed out after ${Math.round(timeoutMs / 1000)}s`);
    throw new FeedError("network", (e as Error).message || "network error");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch and parse one feed. Retries once on timeouts, network errors,
 * 429 and 5xx; a 4xx or a non-feed response fails fast.
 */
export async function fetchFeed(
  source: Source,
  opts: { timeoutMs?: number; retries?: number; fetchImpl?: typeof fetch } = {},
): Promise<RssItem[]> {
  const { timeoutMs = 9000, retries = 1, fetchImpl = fetch } = opts;
  let lastErr: FeedError | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return parseFeed(await fetchOnce(source, timeoutMs, fetchImpl), source);
    } catch (e) {
      lastErr = e as FeedError;
      const transient = lastErr.kind === "timeout" || lastErr.kind === "network" || (lastErr.kind === "http" && (lastErr.status === 429 || (lastErr.status ?? 0) >= 500));
      if (!transient || attempt === retries) break;
      await sleep(500 * (attempt + 1));
    }
  }
  throw lastErr ?? new FeedError("network", "unknown error");
}
