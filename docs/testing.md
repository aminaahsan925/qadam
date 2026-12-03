# Testing

Qadam is tested at two levels: fast unit/integration tests that run without network
or API keys, and an end-to-end suite that drives a real Chromium through every student
journey on a running deployment.

## Unit and integration tests

```bash
npm test          # node --test, no keys or network needed
npm run typecheck
```

53 tests in `tests/`:

| File | Covers |
|---|---|
| `discovery.test.ts` | Real RSS fixtures from every source: parsing, deadlines in 6 date formats, listicle/news/other-nationality filtering, fuzzy de-duplication, retry on 429/5xx, bot-wall detection |
| `matcher.test.ts` | Eligibility paths (degree, CGPA, country, need), Pakistani domicile rules, scores and reasons, sparse-data discount for live listings |
| `multilingual.test.ts` | Language detection (Urdu, Punjabi, Roman Urdu, English), script-purity retry, onboarding extraction, "never guess fee need", fallbacks when Gemini is blocked |
| `gemini.test.ts` | Model fallback on 404/429/5xx/timeouts, hedged requests, key-problem circuit breaker, TTS WAV encoding |
| `agents.test.ts` | The agent pipeline end to end, per-agent timings, one agent failing doesn't stop the crew, preparation plans incl. hackathons |
| `autoapply.test.ts` | Application queue, thresholds, status tracking (submitted → interview → result) |
| `drafter.test.ts`, `documents.test.ts` | Statements built only from the student's facts; PDF and DOCX output |
| `reminders.test.ts` | Phone normalisation, digests at exactly 7/3/1 days, submitted items stop reminding, 4 languages, signed unsubscribe, **double opt-in email**, test accounts never messaged, Brevo + WhatsApp payloads |
| `storage.test.ts` | Two serverless instances sharing Upstash: a queue rebuild can't undo another instance's "I submitted it"; contact changes are seen immediately |

## End-to-end suite

`tests/e2e/e2e.mjs` signs up brand-new students and walks every journey in a real browser,
with a fake microphone playing recorded speech and real files (a CV PDF and a post screenshot
from `tests/e2e/fixtures/`, all synthetic).

```bash
npx playwright install chromium            # once
BASE=https://qadam-five-hazel.vercel.app npm run e2e
BASE=http://localhost:3000 npm run e2e
ONLY=reminders,phone npm run e2e           # run only some sections
```

It writes `e2e-results/report.md`, `results.json` and screenshots (including a screenshot of
any failure). Steps that need Gemini are **skipped, not failed**, on a deployment without a key.
All accounts it creates use `@example.com`, which Qadam never messages.

| Section | What it proves |
|---|---|
| Public pages and security | Landing, `/health`, PWA share target and service worker; 9 endpoints refuse anonymous calls; a forged session cookie is rejected; forged unsubscribe/confirmation links are refused |
| Voice onboarding | Qadam greets, **listens by itself**, detects the end of speech on a pause, transcribes, fills the profile, replies and **listens again with no taps** |
| CV and typed onboarding | CV PDF read into the profile, fee need never guessed, Roman Urdu conversation completes, profile persisted |
| Feed and refresh | Personal greeting, ranked feed with live listings, reasons on every score, *Refresh my matches* sweeps, matches and prepares plans |
| Opportunity | Dated preparation plan (tickable), statement, PDF and DOCX packs, **document review** with quoted edits, apply checklist with copy-ready answers, **Copy** puts the exact value on the clipboard, "I submitted it", interview rehearsal scored, **Submitted** badge on the feed |
| Check a post | Pasted text → verdict in Roman Urdu; Instagram screenshot read and judged; shared post appears in the community feed |
| Advisor chat and speech | Chat answers from the student's matches; Gemini TTS returns audio |
| Reminders | Preview of email + WhatsApp, consent required, invalid number refused, number normalised, test send reports each channel |
| Phone layout | No horizontal overflow on 6 pages at Pixel 7 size |
| Overall | No JavaScript errors on any page |

## Latest results

> **Out of date.** This run is from before the `fix/launch-readiness` changes (no crew panel, zip or "Pull new" any more; new
> checks for refresh and rehearsal). Re-run `npm run e2e` against a deployment of this branch and replace the tables below.

Live run against the deployed site (one test-script step, closing the crew panel after it had already closed itself, was fixed after this run):

- **Target:** https://qadam-five-hazel.vercel.app
- **Build:** 22a82a4 · Gemini on
- **Run:** 2026-12-02T16:51:05.079Z · 2.8 min
- **Result:** 63 passed, 1 failed, 0 skipped

### Public pages and security

| | Check | Detail |
|---|---|---|
| ✅ | landing page loads | Qadam · The agent that applies for you |
| ✅ | health endpoint reports every subsystem | warn · storage:ok discovery:ok gemini:ok google:warn email:ok whatsapp:warn secret:ok cron:ok |
| ✅ | health page renders status rows |  |
| ✅ | installable app with Share target | share → /share-target |
| ✅ | service worker served |  |
| ✅ | anonymous POST /api/chat refused | HTTP 401 |
| ✅ | anonymous POST /api/agents/run refused | HTTP 401 |
| ✅ | anonymous GET /api/draft/chevening refused | HTTP 401 |
| ✅ | anonymous POST /api/profile refused | HTTP 401 |
| ✅ | anonymous POST /api/discover refused | HTTP 401 |
| ✅ | anonymous POST /api/review refused | HTTP 401 |
| ✅ | anonymous POST /api/reminders refused | HTTP 401 |
| ✅ | anonymous POST /api/onboard refused | HTTP 401 |
| ✅ | anonymous POST /api/posts refused | HTTP 401 |
| ✅ | forged session cookie rejected | /sign-in |
| ✅ | bad unsubscribe link refused |  |
| ✅ | bad email-confirmation link refused |  |

### Voice onboarding

| | Check | Detail |
|---|---|---|
| ✅ | new student lands on voice onboarding |  |
| ✅ | Qadam greets, then listens by itself | 8.4 s after tapping Talk |
| ✅ | speech transcribed, turn ends on a pause (no tap) | "My name is Bilal Ahmed, I study Computer Science in Lahore and my CGPA" |
| ✅ | reply arrives | 8.2 s from listening start, incl. ~6 s of speech |
| ✅ | profile card fills from speech | 4 fields |
| ✅ | second turn happens hands-free |  |

### CV and typed onboarding

| | Check | Detail |
|---|---|---|
| ✅ | CV PDF read into the profile | 7 fields · CGPA 3.55 / 4 |
| ✅ | fee need is never guessed from a CV | Fees support: — |
| ✅ | onboarding completes, reply in Roman Urdu | Fikar na karein, hum full scholarships dhoond lain ge. |
| ✅ | profile persisted (signed cookie + storage) | cgpa 3.55 · lang roman · need true |

### Feed and agent crew

| | Check | Detail |
|---|---|---|
| ✅ | feed greets the student by name | Hi Ayesha, 158 opportunities match you today. |
| ✅ | ranked feed with live-discovered listings | 158 rows, 135 live |
| ✅ | matcher explains every score | 158 eligible |
| ✅ | "Pull new" sweeps the sources | Found 1 new opportunity · 4/4 sources responded in 0.7s |
| ✅ | all six agents complete, with a live trace | 6/6 agents |
| ✅ | application packs download as a zip | 14726 bytes |
| ❌ | crew | threw: locator.click: Timeout 30000ms exceeded. |

### Opportunity: prepare, draft, review, apply

| | Check | Detail |
|---|---|---|
| ✅ | opportunity page opens | Google Summer of Code |
| ✅ | 'Prepare me fully' gives a dated plan | 6 steps · Yeh raha aap ka plan — ek ek qadam, deadline se do din pehle mukammal. |
| ✅ | plan steps can be ticked off |  |
| ✅ | statement drafted from the student's own facts |  |
| ✅ | application pack PDF | 2612 bytes |
| ✅ | application pack DOCX | 10567 bytes |
| ✅ | CV reviewed: score + quoted edits + summary | score 65, 4 edits · Ayesha, apka CV saaf suthra hai aur KisanMandi wala point bo |
| ✅ | apply checklist knows the CV was reviewed |  |
| ✅ | copy-ready answers for the official form | 12 fields |
| ✅ | Copy copies the exact answer | 3.55 / 4.00 |
| ✅ | "I submitted it" is recorded |  |
| ✅ | interview rehearsal scores an answer |  |
| ✅ | feed shows the Submitted badge |  |

### Check a post and community feed

| | Check | Detail |
|---|---|---|
| ✅ | pasted post text → verdict | Aap apply kar sakte hain · Ayesha, aap is DAAD EPOS Scholarship ke liye bilkul eligible ho! Iski |
| ✅ | Instagram screenshot read and judged | Aap apply kar sakte hain · ASBS Global Impact Scholarship · Shared by a student |
| ✅ | shared posts join the community feed |  |

### Advisor chat and speech

| | Check | Detail |
|---|---|---|
| ✅ | advisor answers from the student's real matches | gemini-flash-lite-latest · Ayesha, meri jaan, sab se pehle tumhe HEC Need-Based Scholarship dekhni chahiye. |
| ✅ | Qadam speaks (Gemini TTS → WAV) | 181050 bytes · gemini;3076ms |

### Reminders

| | Check | Detail |
|---|---|---|
| ✅ | preview of the next email + WhatsApp | 3 items · ✉ ⏰ 3 deadline qareeb — Qadam |
| ✅ | saving without consent is refused |  |
| ✅ | an invalid number is refused |  |
| ✅ | number normalised and saved | 0300 1234567 |
| ✅ | test send reports each channel (test accounts are never messaged) | Email — skipped (test account)WhatsApp — skipped (test account) |

### Phone layout

| | Check | Detail |
|---|---|---|
| ✅ | fits a phone screen: / | 412px / 412px |
| ✅ | fits a phone screen: /feed | 412px / 412px |
| ✅ | fits a phone screen: /check | 412px / 412px |
| ✅ | fits a phone screen: /opportunity/gsoc-2027 | 412px / 412px |
| ✅ | fits a phone screen: /reminders | 412px / 412px |
| ✅ | fits a phone screen: /health | 412px / 412px |

### Overall

| | Check | Detail |
|---|---|---|
| ✅ | no JavaScript errors in any page |  |
