# API reference

All endpoints live under the app's origin. Unless marked **public**, an endpoint
needs a signed session cookie (`qadam_session`, set by `POST /api/auth`) and
returns `401` without one. Rate-limited endpoints return `429` with `Retry-After`.

## Identity and profile

| Method | Path | Body / query | Returns |
|---|---|---|---|
| POST | `/api/auth` **public** | `{ email, name, provider: "email" }` | Sets the session cookie |
| GET | `/api/auth/google` **public** | — | Redirects to Google OAuth (needs `GOOGLE_CLIENT_ID/SECRET`) |
| GET | `/api/auth/google/callback` **public** | `code`, `state` | Verifies state, sets the session |
| GET | `/api/profile` | — | `{ profile, own, source, email }` |
| POST | `/api/profile` | Profile fields, or `{ action: "sample" }` | Saves to signed cookie + storage |

## Onboarding and voice

| Method | Path | Body | Returns | Limit |
|---|---|---|---|---|
| POST | `/api/onboard` | `{ language, profile, history, text? , audio?: { format, data }, cv?: { mimeType, data } }` (base64) | `{ transcript, reply, language, profile, missing, done }` | 40 / 5 min |
| POST | `/api/voice/transcribe` | `{ audio: { data } }` (base64 WAV) | `{ text, language }` | 30 / min |
| POST | `/api/tts` | `{ text }` | `audio/wav` (header `x-qadam-tts: hit|miss`); `502 {fallback:true}` → browser voice | 30 / min |

## The agent

| Method | Path | Body | Returns | Limit |
|---|---|---|---|---|
| POST | `/api/agent` | `{ messages: [{ role, content }], attachment?: { mimeType, data, name? } }` (PNG/JPG/WEBP/HEIC/PDF, base64) | **NDJSON stream** of events: `step` (`id, tool, label, status: running\|done\|failed, detail`), `card` (`kind: opportunities\|trust\|plan`), `reply` (`text`), `done` (`model, steps, ms`), `error` | 12 / min |
| POST | `/api/verify` | `{ title, org?, applyUrl?, deadline?, amount?, postText?, id? }` | **NDJSON stream**: `step` events, then `{ type: "result", check: { verdict: verified\|likely_real\|unverified\|suspicious\|fake, score, summary, signals[], sources[], officialUrl?, officialDeadline?, steps[] } }` | 10 / min |
| POST | `/api/agent/daily` | — | Runs the student's daily agent now: `{ acted[], message, sent[] }` | 3 / 10 min |

The agent's 14 tools: `search_opportunities`, `check_eligibility`, `get_opportunity_details`,
`read_post`, `verify_opportunity`, `make_plan`, `draft_statement`, `review_document`,
`set_reminders` (only after the student agrees), `mark_application`, `update_profile`,
`remember`, `web_search` (Google Search grounding), `open_web_page` (SSRF-safe).

## Opportunities

| Method | Path | Body / query | Returns | Limit |
|---|---|---|---|---|
| GET | `/api/feed` | — | `{ feed: MatchResult[] }`: every opportunity with `eligible`, `score`, `reasons`, `blockers`, `daysLeft` | — |
| GET | `/api/discover` | — | Last sweep: per-source status | — |
| POST | `/api/discover` | — | Runs a sweep now | 4 / min |
| POST | `/api/agents/run` | — | **SSE stream** of the six-agent crew (events per agent with timings) | 3 / 5 min |
| GET | `/api/agents/run` | — | The last crew's application packs as `application/zip` | — |
| POST | `/api/posts` | `{ text?, url?, image?: { mimeType, data } }` | `{ opportunity, match, reply, shares }` (verdict in the student's language) | 12 / min |
| GET | `/share-target` **public** | Web Share Target (`title`, `text`, `url`, files) | Redirects to `/check?shared=1` | — |

## One application

| Method | Path | Body / query | Returns | Limit |
|---|---|---|---|---|
| GET | `/api/prepare/[id]` | `?refresh=1` | Dated plan, drafted answers, hackathon ideas | 6 / min |
| GET | `/api/draft/[id]` | `?format=pdf\|docx`, `?refresh=1` | Statement JSON, or the pack as PDF / DOCX | — |
| POST | `/api/review` | `{ oppId, docType, file?: { mimeType, data } \| text? }` | `DocReview`: `score, summary, strengths, edits[{quote, suggestion, why, severity}], missing, improved` | 10 / min |
| GET | `/api/autoapply` | — | The student's queue (prepared / submitted) | — |
| POST | `/api/autoapply` | `{ action: "mark", id, status: "prepared"\|"submitted"\|"snoozed" }` | Updated queue | — |
| POST | `/api/rehearse` | `{ action: "start", oppId }` or `{ action: "score", oppId, question, answer }` | Questions, or a scored answer | 30 / min |
| POST | `/api/chat` | `{ messages: [{ role, content }] }` | Streamed text (header `x-qadam-model`); the plain advisor, kept for API clients. The app uses `/api/agent` | 20 / min |

## Reminders

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/api/reminders` | — | `{ contact, channels: { email, whatsapp }, preview }` |
| POST | `/api/reminders` | `{ action: "save", emailOn, whatsappOn, phone, consent: true }` | Saved contact (+ `confirmation` result when a confirmation email was sent) |
| POST | `/api/reminders` | `{ action: "test" }` | `{ results: [{ channel, status: "sent"\|"unconfirmed"\|"not_configured"\|"error", detail }] }`; 3 / 10 min |
| GET | `/api/reminders/confirm?t=` **public** | Signed token from the confirmation email | HTML page; email reminders start |
| GET | `/api/reminders/unsubscribe?t=` **public** | Signed token from any reminder | HTML page; all reminders stop |

## Operations

| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` **public** | `{ status, version, checks[], sources[], lastSweep }`. Raw error detail only for signed-in users |
| GET | `/api/health/gemini` | Forces a fresh Gemini ping |
| GET | `/api/cron` | Daily sweep, then every student's daily agent, then reminders. Requires `Authorization: Bearer $CRON_SECRET` when that variable is set |
