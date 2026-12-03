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
| `agents.test.ts` | The agent pipeline end to end, per-agent timings, one agent failing doesn't stop the crew, preparation plans incl. hackathons |
| `autoapply.test.ts` | Application queue, thresholds, status tracking (submitted → interview → result) |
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
| Feed and refresh | Personal greeting, ranked feed with live listings, reasons on every score, *Refresh my matches* sweeps, matches and prepares plans |
| Opportunity | Dated preparation plan (tickable), statement, PDF and DOCX packs, **document review** with quoted edits, apply checklist with copy-ready answers, **Copy** puts the exact value on the clipboard, "I submitted it", interview rehearsal scored, **Submitted** badge on the feed |
| Check a post | Pasted text → verdict in Roman Urdu; **a fee scam is fact-checked and flagged**, with no "Prepare me fully"; an official programme is rated real; **Google search** (grounding or Google News) returns sources; Instagram screenshot read and judged; **a made-up post with a dead link is not rated real** and the dead link is shown as a warning; no backend errors leak into the steps; **an unverified shared post stays out of other students' feeds** |
| Qadam agent | The agent chooses and runs tools on its own; prepares a plan when asked; the console shows its steps live; a scam pasted in chat gets a warning card; the daily agent acts and logs on the feed |
| Advisor chat and speech | Chat answers from the student's matches; Gemini TTS returns audio |
| Reminders | Preview of email + WhatsApp, consent required, invalid number refused, number normalised, test send reports each channel |
| Phone layout | No horizontal overflow on 6 pages at Pixel 7 size |
| Overall | No JavaScript errors on any page |

## Latest results

> **Out of date for this merge.** These runs are from `main` before the `fix/launch-readiness` changes (statement plans
> instead of drafts, no crew panel or zip, consent on sign-up, new refresh and rehearsal checks). Re-run `npm run e2e`
> against a preview of the merged branch and replace this section.

Live runs against https://qadam-five-hazel.vercel.app on 2026-12-03, after the triage fixes
(fact-checker gate, voice, friendly errors, password sign-in, My applications, nationality filter).

- **Sections run one at a time** on builds 5a56b78–4f9eca0: every check passed, including sign-in
  security (7/7), quick start + My applications on a phone (11/11), CV/typed onboarding, the fact-checker
  (fee scam → *Likely a scam*, a made-up post with a dead link → *suspicious 40/100* with the dead link
  shown, no backend errors in the steps, an unverified shared post kept out of the feed) and the agent
  (search → plan in 14 s).
- **Full run** on build 765a97f: 88 passed, 6 failed. The failures were the Gemini key's **free-tier
  daily limit** (20 requests per model per day, "Quota exceeded … retry in 13h"), used up by the runs
  before it: document review, the screenshot post and the agent fell back to the offline advisor; one
  more was a test locator, fixed since. Turn on billing for the key before a demo (see [deploy.md](deploy.md)).
