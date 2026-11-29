# Khamyabi — Road to Khamyabi

> **Khamyabi** (کامیابی) means _success_ in Urdu.
> This agent reads your profile, finds the scholarships, fellowships and
> internships you actually qualify for, and drafts a ready-to-submit
> application for every one of them.

Built for the Google DevFest Builtathon.

## Why this wins

Students lose opportunities because they don't know they exist and can't
finish the applications in time. Khamyabi fixes both halves of the problem
in one flow:

1. **Discover** — a curated store of real opportunities (Chevening, Fulbright, DAAD, Erasmus Mundus, GSoC, Commonwealth, Gates Cambridge, Rhodes, HEC, Mastercard Foundation).
2. **Match** — a deterministic rules engine scores every opportunity 0–100, explains the fit in plain English, and surfaces blockers.
3. **Draft** — the agent writes a personal statement that quotes _your own_ achievement and goals, never invents facts.
4. **Export** — one click downloads a formatted PDF _and_ DOCX, ready to attach.
5. **Submit on the official site** — the app always stops at ready-to-submit and links you to the real portal.

## The agent loop (five parts)

Follows the architecture guide exactly:

- **Opportunity store** (`src/lib/opportunities.ts`) — seeded curated list with eligibility, deadline and prompts.
- **Student profile** (`src/lib/store.ts`, `/profile`) — a form that matches on degree, CGPA, field, city, skills, financial need.
- **Matching engine** (`src/lib/matcher.ts`) — rules-first; fit score + reasons; no LLM call needed, so it costs nothing to run and is fully testable.
- **Auto-apply engine** (`src/lib/drafter.ts` + `src/lib/documents.ts`) — builds a statement + PDF/DOCX. Optional Claude Sonnet 5.5 rewriting through `src/lib/claude.ts`.
- **Alerts / deadline nudges** — shown in the feed as `closes in N days` chips and a "closing in 30 days" counter.

## Model routing (per the guide)

| Where | Model | Why |
|---|---|---|
| Building the app | Claude Code with Sonnet 5.5 and Opus 4.7/5.5 | Pro covers this |
| Matching and reasons | **no model** | rules engine; deterministic; free |
| Personal statement drafting | Sonnet 5.5 via API (optional, falls back to template) | best quality/cost for essay drafting |
| Future eligibility parsing on raw listings | Haiku 5.5 | cheap and fast at volume |

Set `ANTHROPIC_API_KEY` in `.env.local` to turn on live Sonnet drafting. Without it, the app runs fully offline and still produces personalised PDF/DOCX.

## Quick start

```bash
npm install
npm run build
npm start
# visit http://localhost:3000
```

Run the tests:

```bash
npm test
```

## Tech

- Next.js 16 (App Router, React 19)
- TypeScript, strict mode
- `pdf-lib` for PDF export, `docx` for Word export
- Node's built-in test runner — no extra test deps
- CSS with first-class dark mode

## What's seeded and what's live

- **Seeded**: a curated list of 10 real, well-known opportunities. Expand this with 20+ more during the hackathon by copying entries into `src/lib/opportunities.ts`.
- **Live**: matching, drafting, PDF/DOCX export, the full UI flow.
- **Stops at ready-to-submit**: the app never submits to a real portal.

## Honesty note

Deadlines on well-known programmes change every cycle. The seed list carries last-known dates and the UI tells the student to verify on the official page before they submit.

