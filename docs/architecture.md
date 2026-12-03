# Architecture

Qadam is one Next.js 16 app (App Router, React 19, TypeScript) deployed on Vercel.
Deterministic rules decide **who qualifies**. Google Gemini does what needs
language: listening, reading, writing and speaking. Every Gemini feature has a
non-AI fallback, so the app never strands a student.

## System map

```mermaid
flowchart LR
  subgraph Student
    V[Voice / CV / typing]
    P[Post screenshot, link or text]
    D[CV, SOP, essay]
  end

  subgraph Qadam["Qadam on Vercel"]
    ON[Onboarding agent]
    CK[Post checker]
    CREW[Agent crew]
    PREP[Preparation planner]
    REV[Document reviewer]
    APP[Apply checklist]
    REM[Reminder agent]
    ADV[Advisor chat]
  end

  subgraph Google
    GEM[Gemini 3 Flash / Flash-Lite]
    TTS[Gemini TTS]
  end

  FEEDS[(8 public feeds)]
  KV[(Upstash Redis / Vercel KV)]
  MAIL[Brevo email]
  WA[WhatsApp Cloud API]

  V --> ON --> KV
  P --> CK --> KV
  D --> REV
  FEEDS --> CREW --> KV
  KV --> PREP & APP & ADV & REM
  ON & CK & REV & PREP & ADV -. language .-> GEM
  ON & ADV -. voice .-> TTS
  REM --> MAIL & WA
```

## The agent crew

The daily pipeline is five agents that run in order. *Refresh my matches* runs it on demand
and streams each step over Server-Sent Events (`/api/agents/run`). One agent failing is
reported and the crew carries on with what it has.

| Agent | File | Job | Uses AI? |
|---|---|---|---|
| **Scout** | `src/agents/scout.ts` | Sweeps 8 feeds in parallel, retries 429/5xx/timeouts once, detects bot walls, filters listicles, news and other-nationality-only items | No |
| **Curator** | `src/agents/curator.ts` | Merges the same programme reported by different outlets (token similarity), drops closed listings | No |
| **Matcher** | `src/agents/matcher-agent.ts` → `src/lib/matcher.ts` | Eligibility + 0–100 fit with written reasons; Pakistani domicile rules ("Punjab only"); missing data on a live listing scores lower than a confirmed fit | No, by design |
| **Strategist** | `src/agents/strategist.ts` | Fit × deadline urgency → the top 5 to act on today | No |
| **Scribe** | `src/agents/scribe.ts` → `src/lib/writer.ts` | Builds a statement *plan* from the student's own facts (what each paragraph must do, with "Write:" prompts), 3 in parallel, cached. It never writes the statement | Gemini (template fallback) |

**Why rules first:** "You qualify" must never be a hallucination. Eligibility
is a pure, tested function (`tests/matcher.test.ts`), and the student sees the
exact reason for every score.

## Student-facing agents

| Feature | Route(s) | Library | What Gemini does |
|---|---|---|---|
| Voice / CV / typed onboarding | `/onboarding`, `POST /api/onboard`, `POST /api/voice/transcribe` | `onboard.ts`, `language.ts` | Transcribes speech (Urdu, Punjabi, Roman Urdu, English, mixed), reads CV PDFs/photos, extracts profile fields, replies with empathy in the student's own language and script |
| Qadam speaks | `POST /api/tts` | `gemini.ts` (`geminiSpeak`) | Native Gemini TTS → WAV, sentence-chunked and prefetched; cached in KV; browser speech as fallback |
| Check a post | `/check`, `POST /api/posts`, `/share-target` | `posts.ts`, `community.ts` | Reads a screenshot, link or text into a structured listing; the matcher then judges eligibility |
| Community feed | `/feed` | `community.ts`, `discovery.ts` | — (every checked post becomes a listing for every student it fits) |
| Prepare me fully | `GET /api/prepare/[id]` | `prepare.ts` | Dated step-by-step plan to the deadline, 2–4 pointers per application question (never a written answer), hackathon ideas, team roles and pitch outline (rules plan as fallback) |
| Document review | `POST /api/review` | `review.ts` | Scores a CV/SOP/essay against the opportunity, quotes lines to change with the reason, lists what's missing. No rewritten version: the student keeps their own voice |
| Apply checklist | opportunity page, `POST /api/autoapply` | `autoapply.ts` | — (copy-ready answers from the profile; the student submits on the official portal and marks it submitted) |
| Interview rehearsal | `/rehearse/[id]`, `POST /api/rehearse` | `rehearser.ts` | Asks questions about the student's own application for that programme, and checks each answer for a number, a real name, a result and length, with one improvement |
| Advisor chat | `POST /api/chat` | `chat.ts`, `advisor.ts` | Streams answers grounded in the student's real matches; offline advisor without a key |
| Reminders | `/reminders`, `/api/reminders*`, `/api/cron` | `reminders.ts`, `notify.ts` | — (digest built from the matcher; localized in 4 languages) |

## Gemini client (`src/lib/gemini.ts`)

- **One client for everything**, on Gemini's OpenAI-compatible endpoint (text, images, PDFs, audio), plus the native endpoint for TTS.
- **Two tiers.** *Fast* (Flash-Lite first) for conversation turns; *quality* (Gemini 3 Flash first) for plans, reviews and drafts.
- **Hedged requests.** If the first model hasn't answered within 3.5 s (fast) or 8 s (quality), the next model is raced in parallel; the first good answer wins. A slow or overloaded model can't stall a conversation.
- **Shared model memory.** Models that 404/429/5xx are remembered as bad (in KV, so all serverless instances learn at once), and good ones are tried first.
- **Key problems fail fast.** An invalid or blocked key trips a 60 s circuit breaker instead of retrying every model; `/health` explains the fix.
- **Script purity.** Replies in Urdu or Punjabi are retried if a model leaks other scripts (e.g. Bengali letters).

## Storage (`src/lib/kv.ts`)

| Environment | Backend |
|---|---|
| Vercel + `KV_REST_API_URL`/`KV_REST_API_TOKEN` | Upstash Redis over REST: shared, durable |
| Vercel without KV | `/tmp` (per instance) |
| Local | `./data` folder |

An in-memory cache sits in front. Only the discovered-listings feed has a committed seed (`data/discovered.json`), so a fresh deploy is never empty.

| Key | Holds |
|---|---|
| `discovered` | Live listings + per-source sweep history |
| `profile:<email>` | Student profile (also in a signed cookie; newest wins) |
| `community` | Posts students checked |
| `queue:<email>` | Prepared / submitted applications |
| `contact:<email>`, `subscribers` | Reminder settings and the opt-in list |
| `prep:…`, `draft:…`, `questions:<id>` | Cached plans, statements and interview questions |
| `tts:<hash>` | Cached speech |
| `gemini:models` | Shared good/bad model memory |

## Security

- **Signed sessions.** Cookies are HMAC-sealed with `AUTH_SECRET` (`seal.ts`); a forged or edited cookie is treated as signed-out.
- **Every user endpoint requires a session** and returns 401 otherwise; per-user rate limits on every AI endpoint (e.g. chat 20/min, review 10/min, crew 3 per 5 min, test reminder 3 per 10 min).
- **SSRF-safe link reading.** Post links are fetched only over http(s) to public hosts, with size and time limits (`posts.ts`).
- **Reminders are opt-in twice.** The student ticks consent; email addresses from email sign-in must also click a confirmation link before any reminder is sent (Google sign-in addresses are already verified). Every message has a signed one-tap unsubscribe link. Test domains (`example.com`, `.test`, …) are never messaged.
- **Health detail is private.** `/api/health` hides raw error text from anonymous visitors.
- **Qadam never submits on a student's behalf.** Portals reject bots and the student stays in control; Qadam prepares everything up to the submit button.

## Scheduling

`vercel.json` runs `/api/cron` daily at 06:00 UTC (11:00 in Pakistan), protected by `CRON_SECRET`:
1. Scout sweep (also triggered in the background whenever a student opens the feed and the last sweep is over 6 hours old).
2. Reminder run: at most one message per student per day: deadlines exactly 7, 3 or 1 day away, new matches from the last 26 hours with fit ≥ 55, and a Monday top-3.
