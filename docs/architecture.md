# Architecture

Qadam is one Next.js 16 app (App Router, React 19, TypeScript) deployed on Vercel.
At its centre is a **Gemini function-calling agent** that plans its own steps with 14 tools,
fact-checks what students ask about, and runs on its own every day.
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
    AG[Qadam agent loop · 14 tools]
    VF[Fact-checker]
    DAY[Daily agent + memory]
  end

  subgraph Google
    GEM[Gemini 3 Flash / Flash-Lite]
    TTS[Gemini TTS]
    GS[Google Search grounding]
  end

  FEEDS[(8 public feeds)]
  KV[(Upstash Redis / Vercel KV)]
  MAIL[Brevo email]
  WA[WhatsApp Cloud API]

  V --> ON --> KV
  P --> CK --> KV
  D --> REV
  FEEDS --> CREW --> KV
  KV --> PREP & APP & REM
  AG -- tools --> CK & VF & PREP & REV & APP & REM
  CK --> VF
  VF -. search .-> GS
  DAY --> PREP & VF
  DAY --> MAIL & WA
  ON & CK & REV & PREP & AG & VF -. language .-> GEM
  ON & AG -. voice .-> TTS
  REM --> MAIL & WA
```

## The Qadam agent (`src/lib/agent/`)

**Loop (`loop.ts`, `POST /api/agent`).** Each step, Gemini sees the conversation, the student's
profile and memory, and every tool result so far, then either calls one or more tools (run in
parallel) or answers. Up to 7 steps; the last one has no tools, so it always answers. Each tool
call streams to the student as a live step (NDJSON), along with cards for opportunities, fact-checks
and plans.

- **Gemini 3 thought signatures** come back in `tool_calls[].extra_content` and are echoed
  unchanged; the loop pins one model for the whole run because signatures are model-specific.
- **Guardrails in code, not just the prompt:** eligibility only from the rules engine; a message
  that looks like a post to check (*"is this real?"*, fee/guarantee/WhatsApp patterns) is
  **always fact-checked**, even if the model tries to answer straight away; `set_reminders`
  refuses unless the student agreed; asked for a plan, it makes one for the best eligible match even
  if the model stops after searching; tool errors go back to the model instead of crashing.
- **Offline:** no key, or Gemini down on the first step → the rules advisor answers; a post to check
  still gets the full fact-check (rules + Google News need no Gemini).

**Tools (`tools.ts`)**: `search_opportunities`, `check_eligibility`, `get_opportunity_details`,
`read_post`, `verify_opportunity`, `make_plan`, `draft_statement`, `review_document`,
`set_reminders`, `mark_application`, `update_profile`, `remember`, `web_search`,
`open_web_page`. Each wraps a library the rest of the app already uses.

**Fact-checker (`src/lib/verify.ts`, `POST /api/verify`).** Seven steps, each shown to the student:
1. Scan the post for scam patterns (fees, "100% guaranteed", pressure, personal Gmail, WhatsApp-only, CNIC requests; "no application fee" counts as good).
2. Compare with programmes Qadam has verified.
3. Check where the link goes (official `.gov`/`.edu`/`.ac` and known funders vs. shorteners and free blog hosts).
4. Open the page (SSRF-safe) and read it.
5. **Google Search grounding** (Gemini's native endpoint with `google_search`) for the official programme, deadline and scam warnings, with sources. Grounding has its own quota, and free-tier keys often get none (`429`); then Qadam searches **Google News** instead (free, no key): coverage of the programme plus any scam-warning headlines that name it. A warning about scammers *impersonating* a verified programme is shown as advice, not as a red flag. `/health` shows which one is working.
6. A Gemini judge weighs the evidence (structured JSON; it can't overrule hard rule signals).
7. Verdict: *verified · likely real · unverified · suspicious · fake*, with a score and a summary in the student's language.

Suspicious or fake posts get no "Prepare me fully" button and are removed from every feed.

**Daily agent (`daily.ts`).** Every morning (cron), and when a student opens the feed after 20 h
away, for each student: new eligible matches with fit ≥ 60 and ≥ 7 days left → a plan prepared;
applications prepared but not submitted, ≤ 5 days left → a nudge. Then one message in the
student's language (Gemini-written, template fallback) by email (only if confirmed) and WhatsApp
(only if on). Nothing is acted on twice.

**Memory (`memory.ts`).** Per student in KV: notes the agent chose to remember, the last 60
actions (shown on the feed as *Your agent*), and what it has already notified about.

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
| Qadam agent | Ask Qadam panel, `POST /api/agent` | `agent/loop.ts`, `agent/tools.ts` | Plans and calls tools (function calling), writes the final answer in the student's language |
| Fact-checker | `/check`, `POST /api/verify`, agent tool | `verify.ts` | Google Search grounding for the official programme; judges the evidence |
| Daily agent | `/api/cron`, `POST /api/agent/daily`, feed | `agent/daily.ts`, `agent/memory.ts` | Writes the daily update in the student's language |
| Advisor chat (API only) | `POST /api/chat` | `chat.ts`, `advisor.ts` | Streams answers grounded in the student's real matches; offline advisor without a key |
| Reminders | `/reminders`, `/api/reminders*`, `/api/cron` | `reminders.ts`, `notify.ts` | — (digest built from the matcher; localized in 4 languages) |

## Gemini client (`src/lib/gemini.ts`)

- **One client for everything**, on Gemini's OpenAI-compatible endpoint (text, images, PDFs, audio, **function calling**), plus the native endpoint for TTS and **Google Search grounding**.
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
2. **Daily agent** for every registered student (see above).
3. Reminder run: at most one message per student per day: deadlines exactly 7, 3 or 1 day away, new matches from the last 26 hours with fit ≥ 55, and a Monday top-3.
