import type { OppType } from "./types.ts";

/**
 * Feeds the Scout agent sweeps. Each one was checked against the live
 * network: dead feeds (404, Cloudflare walls, redirects off-host) were
 * removed. Generic Google News queries were dropped: their items are bare
 * headlines (about 20 characters of text), link to a news.google.com
 * redirect rather than the programme, and almost never carry a deadline.
 * The one kept is localised to Pakistan (gl=PK), limited to 30 days, and
 * its headlines usually name who can apply ("Pakistani students can…").
 */
export interface Source {
  id: string;
  name: string;
  url: string;
  /** Default type when the listing text does not say. */
  tag: OppType;
  /** News search results: publisher suffixes stripped, stricter filtering. */
  news?: boolean;
}

const gnews = (q: string) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:30d`)}&hl=en-PK&gl=PK&ceid=PK:en`;

export const SOURCES: Source[] = [
  { id: "scholars4dev", name: "Scholars4Dev", url: "https://www.scholars4dev.com/feed/", tag: "scholarship" },
  { id: "scholarshipscorner", name: "Scholarships Corner", url: "https://scholarshipscorner.website/feed/", tag: "scholarship" },
  { id: "opportunitiescorners", name: "Opportunities Corners", url: "https://opportunitiescorners.com/feed/", tag: "fellowship" },
  { id: "gn-pk-scholarships", name: "Google News · Pakistan scholarships", url: gnews("scholarship for Pakistani students"), tag: "scholarship", news: true },
];
