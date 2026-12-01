# Architecture notes

## Request flow

```
browser --GET /-> FeedPage (server)
                    |
                    + getProfile()            <- JSON file (swap for Supabase)
                    + OPPORTUNITIES           <- curated seed list
                    + rankFeed()              <- rules-first scoring
                              |
                              +-> MatchResult[] -> cards with reasons + score

browser --GET /opportunity/:id-> DraftView (client)
                    |
                    + fetch /api/draft/:id
                              |
                              + matchOpportunity()
                              + templateStatement()  (always)
                              + Gemini rewrite       (if GEMINI_API_KEY)
                                             |
                                             +-> ApplicationPack -> JSON / PDF / DOCX
```

## Why rules first, LLM second

- Eligibility (country, degree, CGPA, need) is deterministic. A hallucinated "you qualify" would be a demo-killer.
- Scoring is testable; `tests/matcher.test.ts` covers the five decision paths.
- Drafting is where creativity matters; that's where Gemini earns its keep.

## What swaps cleanly to production

- `src/lib/store.ts` to Supabase (keep the function signatures).
- `src/lib/opportunities.ts` to a database table with a seeded upsert.
- `GEMINI_API_KEY` in production; the UI already shows a "Written by Google Gemini" chip when the key is set.
