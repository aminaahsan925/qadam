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
| `agents.test.ts` | The six-agent crew end to end, per-agent timings, one agent failing doesn't stop the crew, preparation plans incl. hackathons |
| `autoapply.test.ts` | Application queue, thresholds, submitted tracking, zip of packs |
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
| Feed and agent crew | Personal greeting, ranked feed with live listings, reasons on every score, "Pull new" sweeps 8 sources, all six agents complete, packs download as a zip |
| Opportunity | Dated preparation plan (tickable), statement, PDF and DOCX packs, **document review** with quoted edits, apply checklist with copy-ready answers, **Copy** puts the exact value on the clipboard, "I submitted it", interview rehearsal scored, **Submitted** badge on the feed |
| Check a post | Pasted text → verdict in Roman Urdu; Instagram screenshot read and judged; shared post appears in the community feed |
| Advisor chat and speech | Chat answers from the student's matches; Gemini TTS returns audio |
| Reminders | Preview of email + WhatsApp, consent required, invalid number refused, number normalised, test send reports each channel |
| Phone layout | No horizontal overflow on 6 pages at Pixel 7 size |
| Overall | No JavaScript errors on any page |

## Latest results

Run `npm run e2e` to produce a fresh report in `e2e-results/report.md`.
