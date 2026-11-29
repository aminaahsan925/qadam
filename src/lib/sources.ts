/**
 * Public RSS feeds of opportunity aggregators the discovery agent scans
 * every day. Vercel's outbound network allows all of these; a local dev
 * container that blocks them gracefully falls back to the fixture.
 */
export interface Source {
  id: string;
  name: string;
  url: string;
  kind: "rss" | "atom";
  tag: "scholarship" | "fellowship" | "internship";
}

export const SOURCES: Source[] = [
  {
    id: "scholars4dev",
    name: "Scholars4Dev",
    url: "https://www.scholars4dev.com/feed/",
    kind: "rss",
    tag: "scholarship",
  },
  {
    id: "opportunitydesk",
    name: "Opportunity Desk",
    url: "https://www.opportunitydesk.org/feed/",
    kind: "rss",
    tag: "fellowship",
  },
  {
    id: "youthop",
    name: "Youth Opportunities",
    url: "https://www.youthop.com/feed",
    kind: "rss",
    tag: "fellowship",
  },
  {
    id: "google-news-scholarships",
    name: "Google News · scholarships",
    url: "https://news.google.com/rss/search?q=scholarship+apply+2027&hl=en",
    kind: "rss",
    tag: "scholarship",
  },
  {
    id: "google-news-fellowships",
    name: "Google News · fellowships",
    url: "https://news.google.com/rss/search?q=fellowship+apply+2027&hl=en",
    kind: "rss",
    tag: "fellowship",
  },
];
