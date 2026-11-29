# Qadam · Opportunity agent

> **Qadam** (قدم) means _step_ in Urdu — every opportunity begins with one.
> An AI agent that reads your profile, finds the scholarships, fellowships
> and internships you actually qualify for, and drafts a ready-to-submit
> application for every one of them.

Built for the **Google DevFest Builtathon**.

## Why this wins

Students lose opportunities for two reasons: they don't know they exist,
and they can't finish the applications. Qadam fixes both halves in one flow.

1. **Discover** — a curated store of 30 real opportunities (Chevening, Fulbright, DAAD, Erasmus Mundus, GSoC, Commonwealth, Gates Cambridge, Rhodes, HEC, Mastercard, Schwarzman, Knight-Hennessy, Clarendon, Vanier, MEXT, CSC, Türkiye Scholarships, KAIST, Aga Khan Foundation, Islamic Development Bank, Swedish Institute, Reach Oxford, Yenching, Meta PhD, Google PhD, Mitacs Globalink, DAAD WISE, UNDP Internships, World Bank, Schmidt Science).
2. **Match** — a deterministic rules engine scores every opportunity 0–100, explains the fit in plain English, and surfaces blockers.
3. **Draft** — a personal statement that quotes _your own_ achievement and goals, never invents facts. Downloads as PDF and DOCX.
4. **Voice onboarding** — the profile page accepts voice input in English or **اردو**. The agent types what you say into the achievement and goals boxes.
5. **Ready to submit** — the app always stops at ready-to-submit and links you to the real portal. Never submits on its own.

## The agent loop

Follows the architecture guide exactly:

- **Opportunity store** (`src/lib/opportunities.ts`) — 30 curated programmes with eligibility, deadlines and prompts.
- **Student profile** (`src/lib/store.ts`, `/profile`) — form + Urdu/English voice input.
- **Matching engine** (`src/lib/matcher.ts`) — rules-first; eligibility blockers, 0–100 fit score, human-readable reasons. Deterministic, testable, free to run.
- **Auto-apply engine** (`src/lib/drafter.ts` + `src/lib/documents.ts`) — builds a statement + PDF/DOCX. Optional Claude Sonnet 5.5 path via `src/lib/claude.ts`.
- **Alerts / deadline nudges** — shown in the feed as `closes in N days` chips and a "closing in 30 days" counter.

## Model routing (per the guide)

| Where | Model | Why |
|---|---|---|
| Building the app | Claude Code with Sonnet 5.5 and Opus 4.7 | Pro covers this, no API spend |
| Matching and reasons | **no model** | rules engine; deterministic; free |
| Personal statement drafting | Sonnet 5.5 via API (optional) | best quality/cost — falls back to offline template |
| Future eligibility parsing on raw listings | Haiku 5.5 | cheap and fast at volume |

Set `ANTHROPIC_API_KEY` to turn on Sonnet drafting. Without it, the app runs **fully offline** and still produces personalised PDF/DOCX. The UI shows a "Written by Claude Sonnet" chip when the key is live.

## Quick start

```bash
npm install
npm run dev
# http://localhost:3000
```

Tests (10 passing, covers matcher, drafter, PDF and DOCX export):

```bash
npm test
```

Deploy to Vercel: see `docs/deploy.md`.

## Tech

- Next.js 16 (App Router, React 19, Turbopack)
- TypeScript strict mode
- `pdf-lib` for PDF, `docx` for Word
- Node's built-in test runner — no extra test deps
- Inter + Fraunces via `next/font`
- CSS tokens with first-class dark mode
- Web Speech API for Urdu/English voice input

## Honesty note

Deadlines on well-known programmes change every cycle. The seed list carries last-known dates; the UI tells the student to verify on the official page before submitting. The agent never submits on your behalf — it stops at ready-to-submit, by design.

