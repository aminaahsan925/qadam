import type { OppType } from "./types.ts";

/**
 * Feeds the Scout agent sweeps. Each one was checked against the live
 * network: dead feeds (404, Cloudflare walls, redirects off-host) were
 * removed. Google News queries are localised to Pakistan (gl=PK) and
 * limited to the last 30 days so results are current and relevant.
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
  { id: "gn-fully-funded", name: "Google News · fully funded", url: gnews('"fully funded" scholarship international students'), tag: "scholarship", news: true },
  { id: "gn-fellowships", name: "Google News · fellowships", url: gnews('fellowship 2027 "fully funded" apply'), tag: "fellowship", news: true },
  { id: "gn-internships", name: "Google News · internships", url: gnews("internship 2027 Pakistani students apply"), tag: "internship", news: true },
  { id: "gn-hackathons", name: "Google News · hackathons", url: gnews('hackathon ("call for applications" OR "registration open" OR "apply now" OR "applications open")'), tag: "hackathon", news: true },
];
