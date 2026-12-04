<div align="center">

<img src="public/logo.png" width="96" alt="Qadam logo" />

# Qadam · قدم

**Your future shouldn't depend on who you know.**

Qadam is a free AI scholarship buddy for Pakistani students. It finds every scholarship, internship and fellowship a student truly qualifies for, checks whether a post is real or a scam, and walks them to the deadline, in English, Urdu, Roman Urdu or Punjabi.

[**Live app**](https://qadam-five-hazel.vercel.app) · [System status](https://qadam-five-hazel.vercel.app/health) · [User guide](docs/user-guide.md) · [Architecture](docs/architecture.md)

Built with **Google Gemini** for the **Google DevFest Builtathon 2026**.

<img src="docs/images/landing.png" alt="Qadam landing page" width="820" />

</div>

---

## Contents

- [The problem](#the-problem)
- [What Qadam does](#what-qadam-does)
- [Why it is an agent, not a chatbot](#why-it-is-an-agent-not-a-chatbot)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Testing](#testing)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Team](#team)

## The problem

Every year, thousands of Pakistani students miss opportunities they could have won:

- **They hear too late.** Opportunities spread as Instagram posts and WhatsApp forwards, not official lists. Many are already closed by the time a student sees them.
- **They apply for the wrong one.** Eligibility is confusing: CGPA cut-offs, degree level, provincial domicile quotas. Students skip what they would win and waste weeks on what they can't.
- **They get scammed.** "Pay Rs 2,000 on JazzCash to confirm your seat" posts target exactly these students.
- **Help costs money.** A counsellor is out of reach for most families, and many students think in Urdu or Punjabi, not English.

## What Qadam does

| | Feature | What the student gets |
|---|---|---|
| 🛡️ | **Scam check** | Paste a post, link or screenshot. Qadam checks it against scam patterns (fees, "guaranteed selection", personal numbers, CNIC requests), where the link really goes, the official programme page and Google Search, then answers in plain words: real, suspicious or fake. No sign-up needed. |
| 🎯 | **Honest matches** | A daily feed of live opportunities ranked by a deterministic rules engine. Every "you qualify" has a rule behind it (degree, graduation year, CGPA, domicile, age, language), and every "doesn't fit" says why. |
| ⚡ | **4-tap onboarding** | Degree, field, CGPA, city. About 30 seconds on a phone. Or just talk, in any of the four languages, or upload a CV. |
| 🗓️ | **Plan to the deadline** | A dated plan for each application, a statement plan built from the student's real facts, and a document checklist. Qadam coaches; the words stay the student's own. |
| 📝 | **Document review** | Upload a CV or statement and get a score for that specific opportunity, quoted lines to improve and what is missing. |
| ✅ | **Apply with Qadam** | Details ready to copy into the official form, the papers Pakistani forms ask for, a calendar file, PDF and DOCX downloads, and status tracking from *submitted* to *result*. |
| 🔔 | **Reminders** | Emails 7, 3 and 1 day before a deadline, and when a strong new match appears, in the student's language. Double opt-in and one-tap unsubscribe. |
| 💬 | **Ask Qadam** | An agent console: type, speak or attach a screenshot and watch each step the agent takes. Includes interview rehearsal on the student's own application. |
| 📲 | **WhatsApp scam check** | Forward a suspicious post to Qadam's WhatsApp number and get a verdict back (off until the business number is verified). |
| 🔒 | **Student data** | Download everything Qadam stores, or delete the account, from the profile page. |

Qadam **never submits or writes an application for the student.** Portals need the student's own account, panels look for the student's own voice, and the student stays in control.

<p align="center"><img src="docs/images/phone-landing.png" alt="Qadam on a phone" width="300" /></p>

## Why it is an agent, not a chatbot

| | Chatbot | Qadam |
|---|---|---|
| **Who starts?** | You ask, every time | It finds matches and messages you first |
| **Deadlines** | Often out of date | Live listings, swept every morning |
| **"Do I qualify?"** | Can guess wrong | Rule-checked against your profile |
| **Scam posts** | No warning | Fact-checked, with sources |
| **Memory** | Starts over | Tracks every application and plan |

- **Decides its own steps.** Ask *"find me a fully funded master's in Germany and plan it"* and the agent searches, checks eligibility, fact-checks and plans, choosing among its tools step by step with Gemini function calling. Every step streams live.
- **Acts every day on its own.** A daily run finds new strong matches, prepares plans and sends one reminder message per student.
- **Remembers.** Per-student memory of preferences, worries and actions, used in later conversations.

## How it works

```
 Live feeds ──► Scout ──► Curator ──► Matcher ──► Strategist ──► Scribe ──► Courier
 (scholarships,  fetch    de-duplicate  rules engine   rank by fit     statement    PDF / DOCX
  internships,   7 feeds  drop closed   scores 0-100   × urgency       plans        application
  hackathons)                           with reasons                   (Gemini)     pack
```

- **Rules decide eligibility, Gemini handles language.** A "you qualify" is never a model guess.
- **Every post a student asks about is fact-checked**, even when the model would skip it.
- **Never stalls.** Slow Gemini calls race a second model, model health is shared across instances, and every AI feature has a non-AI fallback with a hard time limit.
- **Safe by default.** Signed sessions, authentication and rate limits on every endpoint, SSRF-safe link fetching, and consent before any message is sent.

Full details: [docs/architecture.md](docs/architecture.md).

## Tech stack

| Layer | Technology |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript |
| AI | Google Gemini (Flash and Flash-Lite, function calling, vision, Search grounding, TTS) |
| Storage | Upstash Redis (local file fallback in development) |
| Hosting | Vercel (serverless functions, daily cron) |
| Messaging | Gmail SMTP or Brevo for email, Meta WhatsApp Cloud API |
| Documents | pdf-lib, docx |

## Getting started

**Requirements:** Node.js 22 or newer.

```bash
git clone https://github.com/aminaahsan925/qadam.git
cd qadam
npm install
cp .env.example .env.local
```

Add a free Gemini key from [Google AI Studio](https://aistudio.google.com/apikey) to `.env.local`:

```bash
GEMINI_API_KEY=your-key
AUTH_SECRET=$(openssl rand -base64 32)
```

Start the app at http://localhost:3000:

```bash
npm run dev
```

No key? The app still runs: every AI feature falls back to a rule-based version.

## Configuration

Every variable is optional except `AUTH_SECRET` in production. Each one upgrades a fallback.

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI features; the model is chosen automatically if unset |
| `AUTH_SECRET` | Signs session cookies (required in production) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" sign-in |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis storage |
| `CRON_SECRET` | Locks the daily agent run to Vercel's scheduler |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_APP_PASSWORD` | Email reminders through Gmail |
| `BREVO_API_KEY`, `REMINDER_FROM_EMAIL` | Email reminders through Brevo instead |
| `WHATSAPP_ENABLED`, `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE`, `WHATSAPP_TEMPLATE_LANG` | WhatsApp reminders |
| `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | WhatsApp scam-check bot webhook |
| `APP_URL` | Public URL used in reminder links |
| `AI_DAILY_BUDGET` | Gemini calls one student may make per day (default 250) |
| `ADMIN_EMAILS` | Accounts that may approve community posts |
| `CONTACT_EMAIL` | Shown on the privacy page |

Deployment steps and troubleshooting: [docs/deploy.md](docs/deploy.md). WhatsApp setup: [docs/whatsapp-setup.md](docs/whatsapp-setup.md).

## Testing

```bash
npm test              # unit and integration tests
npm run typecheck     # TypeScript
BASE=http://localhost:3000 npm run e2e   # full browser journey (Playwright + Chromium)
```

Latest results and what each suite covers: [docs/testing.md](docs/testing.md).

## Project structure

```
src/
  app/          Pages and API routes (Next.js App Router)
    api/        Endpoints: agent, check, feed, prepare, review, reminders, whatsapp, cron …
  agents/       The six-agent pipeline (Scout, Curator, Matcher, Strategist, Scribe, Courier)
  lib/          Matcher, scam rules, Gemini client, storage, auth, notifications
  data/         Curated opportunity list
tests/          Unit, integration and end-to-end tests
docs/           Architecture, API, deployment, testing and user guides
public/         Logo, icons, mascot images, service worker
```

## Documentation

| Document | For |
|---|---|
| [User guide](docs/user-guide.md) | Students: every feature, step by step |
| [Architecture](docs/architecture.md) | Agents, Gemini usage, storage and security |
| [API](docs/api.md) | Every endpoint |
| [Deployment](docs/deploy.md) | Environment variables, email and WhatsApp setup |
| [Testing](docs/testing.md) | Test suites and latest results |
| [Demo script](scripts/demo-script.md) | The 3-minute demo |

## A note on honesty

Live listings come from public feeds and posts students share. Qadam labels where each one came from, links the original, and asks students to confirm details on the official page. Curated listings show the date they were last checked.

## Team

Built by **Amina Ahsan** and **Muneeb Shafiq**.
