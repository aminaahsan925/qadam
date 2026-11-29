import type { Source } from "./sources.ts";

export interface RssItem {
  title: string;
  link: string;
  description: string;
  pubDate: string;
  sourceId: string;
  sourceName: string;
}

/** Tiny XML parser: good enough for well-formed RSS 2.0 and Atom feeds. */
function textBetween(xml: string, tag: string): string {
  const open = new RegExp(`<${tag}[^>]*>`, "i");
  const close = new RegExp(`</${tag}>`, "i");
  const m = open.exec(xml);
  if (!m) return "";
  const after = xml.slice(m.index + m[0].length);
  const c = close.exec(after);
  if (!c) return "";
  return after.slice(0, c.index).replace(/<!\[CDATA\[|\]\]>/g, "").trim();
}

function allMatches(xml: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push(m[1]);
  return out;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fetchFeed(source: Source, timeoutMs = 10000): Promise<RssItem[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(source.url, {
      signal: ctrl.signal,
      headers: { "user-agent": "Khamyabi/1.0 opportunity agent" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const items = allMatches(xml, "item");
    const entries = items.length ? items : allMatches(xml, "entry");
    return entries.slice(0, 20).map((block) => ({
      title: decodeEntities(textBetween(block, "title")),
      link: decodeEntities(textBetween(block, "link")) || decodeEntities(textBetween(block, "id")),
      description: decodeEntities(textBetween(block, "description") || textBetween(block, "summary") || textBetween(block, "content")).slice(0, 320),
      pubDate: textBetween(block, "pubDate") || textBetween(block, "updated") || textBetween(block, "published"),
      sourceId: source.id,
      sourceName: source.name,
    }));
  } finally {
    clearTimeout(timer);
  }
}
