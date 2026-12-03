# Testing

Qadam is tested at two levels: fast unit/integration tests that run without network
or API keys, and an end-to-end suite that drives a real Chromium through every student
journey on a running deployment.

## Unit and integration tests

```bash
npm test          # node --test, no keys or network needed
npm run typecheck
```

66 tests in `tests/`:

| File | Covers |
|---|---|
| `discovery.test.ts` | Real RSS fixtures from every source: parsing, deadlines in 6 date formats, listicle/news/other-nationality filtering (incl. "to Bangladeshi students", "Southern Africans", Indian states), news with no deadline or call to apply dropped, fuzzy de-duplication, retry on 429/5xx, bot-wall detection |
| `matcher.test.ts` | Eligibility paths (degree, CGPA, country, need), Pakistani domicile rules, scores and reasons, sparse-data discount for live listings |
| `multilingual.test.ts` | Language detection (Urdu, Punjabi, Roman Urdu, English), script-purity retry, onboarding extraction, "never guess fee need", fallbacks when Gemini is blocked |
| `gemini.test.ts` | Model fallback on 404/429/5xx/timeouts, hedged requests, key-problem circuit breaker, TTS WAV encoding |
| `agents.test.ts` | The six-agent crew end to end, per-agent timings, one agent failing doesn't stop the crew, preparation plans incl. hackathons |
| `autoapply.test.ts` | Application queue, thresholds, submitted tracking, zip of packs |
| `drafter.test.ts`, `documents.test.ts` | Statements built only from the student's facts; PDF and DOCX output |
| `reminders.test.ts` | Phone normalisation, digests at exactly 7/3/1 days, submitted items stop reminding, 4 languages, signed unsubscribe, **double opt-in email**, test accounts never messaged, Brevo + WhatsApp payloads |
| `agent-loop.test.ts` | The agent loop with a scripted Gemini: tools chosen step by step and run in parallel, **thought signatures echoed back on the same model**, tool errors returned to the model, offline fallback; posts always fact-checked; plan made when asked; fact-checker verdicts (fee scam → fake, official programme → verified, **a made-up post with a dead link or no independent proof is never rated real**), Google News fallback; daily agent acts once per match and messages only confirmed, opted-in students |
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
| Sign-in security | Account needs a password; no password or a wrong one is refused; an email can't be registered twice; the browser can't claim a Google sign-in; **Try the demo** opens a sample feed |
| Quick start on a phone | 4-tap onboarding on an iPhone-size screen, profile saved, feed fits the screen, 20 cards per page, tab bar, Today strip, **Ask** opens the agent, **My applications**: add matches, mark one submitted |
| Public pages and security | Landing, `/health`, PWA share target and service worker; 12 endpoints refuse anonymous calls; a forged session cookie is rejected; forged unsubscribe/confirmation links are refused |
| Voice onboarding | Opened from "Rather talk?"; Qadam greets, **listens by itself**, detects the end of speech on a pause, transcribes, fills the profile, replies and **listens again with no taps** |
| CV and typed onboarding | CV PDF read into the profile, fee need never guessed, Roman Urdu conversation completes, profile persisted |
| Feed and agent crew | Personal greeting, ranked feed with live listings, reasons on every score, "Pull new" sweeps 8 sources, all six agents complete, packs download as a zip |
| Opportunity | Dated preparation plan (tickable), statement, PDF and DOCX packs, **document review** with quoted edits, apply checklist with copy-ready answers, **Copy** puts the exact value on the clipboard, "I submitted it", interview rehearsal scored, **Submitted** badge on the feed |
| Check a post | Pasted text → verdict in Roman Urdu; **a fee scam is fact-checked and flagged**, with no "Prepare me fully"; an official programme is rated real; **Google search** (grounding or Google News) returns sources; Instagram screenshot read and judged; **a made-up post with a dead link is not rated real** and the dead link is shown as a warning; no backend errors leak into the steps; **an unverified shared post stays out of other students' feeds** |
| Qadam agent | The agent chooses and runs tools on its own; prepares a plan when asked; the console shows its steps live; a scam pasted in chat gets a warning card; the daily agent acts and logs on the feed |
| Advisor chat and speech | Chat answers from the student's matches; Gemini TTS returns audio |
| Reminders | Preview of email + WhatsApp, consent required, invalid number refused, number normalised, test send reports each channel |
| Phone layout | No horizontal overflow on 6 pages at Pixel 7 size |
| Overall | No JavaScript errors on any page |

## Latest results

Live run against the deployed site. The one failure was the API key's **free-tier rate limit**
("Gemini's free-tier rate limit was hit") during document review, after several back-to-back full
runs; the same check passed in the two runs before it. See *Gemini quota* in [deploy.md](deploy.md).

- **Target:** https://qadam-five-hazel.vercel.app
- **Build:** 8e88045 · Gemini on
- **Run:** 2026-12-03T17:06:59.622Z · 7.7 min
- **Result:** 74 passed, 1 failed, 0 skipped

### Public pages and security

| | Check | Detail |
|---|---|---|
| ✅ | landing page loads | Qadam · The agent that applies for you |
| ✅ | health endpoint reports every subsystem | warn · storage:ok discovery:ok gemini:ok search:warn google:warn email:ok whatsapp:warn secret:ok cron:ok |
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
| ✅ | anonymous POST /api/agent refused | HTTP 401 |
| ✅ | anonymous POST /api/verify refused | HTTP 401 |
| ✅ | anonymous POST /api/agent/daily refused | HTTP 401 |
| ✅ | forged session cookie rejected | /sign-in |
| ✅ | bad unsubscribe link refused |  |
| ✅ | bad email-confirmation link refused |  |

### Voice onboarding

| | Check | Detail |
|---|---|---|
| ✅ | new student lands on voice onboarding |  |
| ✅ | Qadam greets, then listens by itself | 8.4 s after tapping Talk |
| ✅ | speech transcribed, turn ends on a pause (no tap) | "My name is Ali, I study computer science in Lahore and my CGPA is 3.2." |
| ✅ | reply arrives | 8.2 s from listening start, incl. ~6 s of speech |
| ✅ | profile card fills from speech | 4 fields |
| ✅ | second turn happens hands-free |  |

### CV and typed onboarding

| | Check | Detail |
|---|---|---|
| ✅ | CV PDF read into the profile | 7 fields · CGPA 3.55 / 4 |
| ✅ | fee need is never guessed from a CV | Fees support: — |
| ✅ | onboarding completes, reply in Roman Urdu | Fikar na karo, hum fully funded scholarships dhoondhein ge. Germany mein AI ke liye bohot |
| ✅ | profile persisted (signed cookie + storage) | cgpa 3.55 · lang roman · need true |

### Feed and agent crew

| | Check | Detail |
|---|---|---|
| ✅ | feed greets the student by name | Hi Ayesha, 188 opportunities match you today. |
| ✅ | ranked feed with live-discovered listings | 188 rows, 165 live |
| ✅ | matcher explains every score | 188 eligible |
| ✅ | "Pull new" sweeps the sources | Found 1 new opportunity · 8/8 sources responded in 0.6s |
| ✅ | all six agents complete, with a live trace | 6/6 agents |
| ✅ | application packs download as a zip | 14810 bytes |

### Opportunity: prepare, draft, review, apply

| | Check | Detail |
|---|---|---|
| ✅ | opportunity page opens | Google Summer of Code |
| ✅ | 'Prepare me fully' gives a dated plan | 6 steps · Ayesha, GSoC ke liye apka profile zabardast hai, chalo mil kar aik sol |
| ✅ | plan steps can be ticked off |  |
| ✅ | statement drafted from the student's own facts |  |
| ✅ | application pack PDF | 2610 bytes |
| ✅ | application pack DOCX | 10561 bytes |
| ❌ | review | threw: page.waitForSelector: Timeout 120000ms exceeded. |
| ✅ | apply checklist knows the CV was reviewed |  |
| ✅ | copy-ready answers for the official form | 12 fields |
| ✅ | Copy copies the exact answer | 3.55 / 4.00 |
| ✅ | "I submitted it" is recorded |  |
| ✅ | interview rehearsal scores an answer |  |
| ✅ | feed shows the Submitted badge |  |

### Check a post and community feed

| | Check | Detail |
|---|---|---|
| ✅ | pasted post text → verdict | Aap apply kar sakte hain · Ayesha, mubarak ho, tum is scholarship ke liye eligible ho! Iski deadl |
| ✅ | fact-checker flags a fee scam as fake/suspicious | Likely a scam · 0/100 · 5 checks |
| ✅ | “Prepare me fully” hidden for a scam |  |
| ✅ | official programme rated real | verified 95/100 |
| ✅ | fact-checker searches Google (grounding, or Google News when grounding has no quota) | Google News · 6 sources · 6 report(s) · no scam warnings |
| ✅ | Instagram screenshot read and judged | Aap apply kar sakte hain · ASBS Global Impact Scholarship · ASBS |
| ✅ | shared posts join the community feed |  |

### Advisor chat and speech

| | Check | Detail |
|---|---|---|
| ✅ | advisor answers from the student's real matches | gemini-flash-lite-latest · Ayesha, agar aapka pehla focus Master's in AI in Germany hai aur financial need |
| ✅ | Qadam speaks (Gemini TTS → WAV) | 181050 bytes · store;8ms |

### Qadam agent

| | Check | Detail |
|---|---|---|
| ✅ | agent chooses and runs tools on its own | search_opportunities, get_opportunity_details, make_plan · 4 steps · gemini-flash-lite-latest · 26s |
| ✅ | agent prepares a plan when asked |  |
| ✅ | console shows the agent's steps live | ✓Fact-checking: is it real?fake · 0/100 / ✓Read the post for scam patterns2 warning sign(s) / ✓Compared with programmes Qadam has verifiedNo |
| ✅ | scam warning card in chat |  |
| ✅ | proactive agent acts and logs on the feed | 6 entries · 22:06Found “Türkiye Scholarships” (fit 66) and prepared a 79-day plan · on its own |

### Reminders

| | Check | Detail |
|---|---|---|
| ✅ | preview of the next email + WhatsApp | 1 items · ✉ ⏰ 1 deadline qareeb — Qadam |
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
