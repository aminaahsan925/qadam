# Qadam · قدم · the opportunity agent

> **Qadam** means _step_ in Urdu. Qadam is the career counsellor every Pakistani
> student deserves but can't afford: it finds the scholarships, fellowships and
> internships you actually qualify for, drafts the application, and coaches you
> for the interview.

Built for the **Google DevFest Builtathon**.

## What it does

1. **Onboards by voice, CV or chat — in your language.** Talk to Qadam in Urdu, Punjabi, Roman Urdu or English (or mix them), upload a CV (PDF or photo), or type. Gemini transcribes, fills a live profile card, and replies like a caring older sibling in the same language and script. Qadam speaks back.
2. **Checks any post you saw.** Screenshot, link or text from Instagram, LinkedIn, WhatsApp or Facebook → Gemini reads it → the rules engine decides eligibility (including Pakistani domicile rules like "Punjab only") → a verdict in your language. Installed as an app, Qadam sits in the phone's **Share** menu.
3. **Students are the scouts.** Every checked post joins a community feed for every student it fits.
4. **Discovers live** from 8 feeds (scholarships, fellowships, internships, hackathons), in parallel, every day.
5. **Prepares you fully.** For any scholarship, internship or hackathon: a dated step-by-step plan to the deadline (HEC attestation, references, documents…), drafted answers to the application's questions, and — for hackathons — project ideas built on your skills, team roles and a pitch outline. Plus statement drafting, PDF/DOCX packs and interview practice.
6. **Stops at ready-to-submit.** Portals reject bots, so Qadam prepares everything and links the official page.

## Architecture

```
            ┌──────────── Vercel Cron 06:00 UTC ─┐   feed older than 6 h → after() refresh
            ▼                                    ▼
 ┌────────────────────────────────────────────────────────────────────────────┐
 │ SCOUT     7 feeds in parallel · retry · bot-wall detection · per-source     │
 │           status · filters listicles / news / other-nationality / video     │
 │ CURATOR   cross-source duplicate merge (token similarity) · drops closed    │
 │ MATCHER   deterministic eligibility + 0–100 fit · written reasons           │
 │ STRATEGIST  fit × deadline urgency → top 5 today                            │
 │ SCRIBE    Gemini → factual template · 3 in parallel · cached               │
 │ COURIER   PDF per pack · zip · per-student application queue                │
 └────────────────────────────────────────────────────────────────────────────┘
        │ SSE live trace (every handoff, per-agent timings)
        ▼
 Feed · Pack · Rehearser · Advisor chat · /health status board
```

| Layer | Where | Design |
|---|---|---|
| Discovery | `src/lib/{sources,fetcher,extractor,discovery}.ts` | Parallel sweep with per-source time budget; one retry on 429/5xx/timeouts; deadlines parsed from the full post body (6 date formats); host country kept separate from eligibility; fuzzy de-duplication across outlets; concurrent sweeps share one run |
| Matching | `src/lib/matcher.ts` | Pure function, no model. Missing data on live listings earns less than a confirmed fit |
| AI | `src/lib/gemini.ts`, `writer.ts`, `advisor.ts` | One Gemini client: key in header, model fallback on 404/429/5xx/timeout, fail-fast + 60 s circuit breaker on bad keys, streaming. With no key, chat uses an offline advisor built from the student's own matches |
| Storage | `src/lib/kv.ts` | Vercel KV / Upstash when configured, else `/tmp` on Vercel or `./data` locally, with an in-memory cache and a committed seed feed |
| Identity | `src/lib/{seal,auth,profile}.ts` | HMAC-signed cookies (sessions can't be forged); profile in a signed cookie + KV, newest wins; Google OAuth with CSRF state |
| API safety | `src/lib/ratelimit.ts`, every route | Session required on every user endpoint; per-user rate limits on chat, crew, sweeps and rehearsal |
| Observability | `/health`, `/api/health` | Storage round-trip, every source, Gemini (pinged at most every 5 min), OAuth, signing secret, cron |

## Environment

All optional; each one only upgrades a fallback.

| Variable | Turns on |
|---|---|
| `GEMINI_API_KEY` | Gemini drafting, chat and interview questions (`GEMINI_MODEL` pins a model) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Real Google sign-in (redirect URI `<domain>/api/auth/google/callback`) |
| `AUTH_SECRET` | Private cookie-signing key (set this in production) |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Durable shared storage (Vercel KV / Upstash) |
| `CRON_SECRET` | Locks `/api/cron` to Vercel's scheduler |
| `BREVO_API_KEY`, `REMINDER_FROM_EMAIL` | Email reminders (Brevo free tier; the sender is a verified address, no domain needed) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE`, `WHATSAPP_TEMPLATE_LANG` | WhatsApp reminders via the Meta WhatsApp Cloud API (template body uses `{{1}}` name, `{{2}}` reminder) |
| `APP_URL` | Public site URL used in reminder links (defaults to the Vercel production URL) |

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # 40 tests: real feed fixtures, matcher, domicile rules, languages, Gemini fallback, crew, plans
npm run typecheck
```

## Honesty note

Live listings are parsed from public feeds; Qadam marks them as live, shows where each fact came from,
and asks the student to verify on the official page. Curated deadlines carry the last known date.
The agent never submits on anyone's behalf.
