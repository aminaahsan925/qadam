# Qadam · قدم

> **Qadam** means *step* in Urdu. It's the opportunity counsellor every Pakistani student
> deserves but can't afford: it **talks with them in their own language**, finds the
> scholarships, internships and hackathons they actually qualify for, **checks the posts they
> see on Instagram, LinkedIn and WhatsApp**, gets every application ready, and **reminds them
> before deadlines**.

**Live:** https://qadam-five-hazel.vercel.app · **Status:** [/health](https://qadam-five-hazel.vercel.app/health) · Built for the **Google DevFest Builtathon** with **Google Gemini**.

## The problem

- Opportunities reach Pakistani students as **social posts and forwards**, not official lists: scattered, in English, often closed, sometimes fake.
- Eligibility is confusing (CGPA bars, degree level, **provincial domicile** quotas), so students skip what they'd win or waste weeks on what they can't.
- A counsellor costs money most families don't have, and many students **think in Urdu or Punjabi**, not English.

## What Qadam does

| | Feature | Powered by |
|---|---|---|
| 🎙️ | **Voice-first onboarding** in Urdu, Punjabi, Roman Urdu or English (or mixed). Hands-free: Qadam listens, fills the profile live, replies with empathy **out loud**, and listens again. Or upload a CV, or type. | Gemini (speech, PDFs, images) + Gemini TTS |
| 📲 | **Check a post.** Screenshot, link or text from Instagram/LinkedIn/WhatsApp → *"you can apply"* or *"not for you, because…"* in your language. Installed on a phone, Qadam sits in the **Share** menu. | Gemini vision + rules |
| 👥 | **Community feed.** Every checked post reaches every other student it fits. | — |
| 🔎 | **Live discovery** from 4 sources daily, de-duplicated and ranked by a **deterministic matcher** that explains every score. | Rules (no AI guessing) |
| 🤖 | **Six-agent crew** (Scout → Curator → Matcher → Strategist → Scribe → Courier), streamed live. | Gemini for drafting |
| 🗓️ | **Prepare me fully.** A dated plan to the deadline; for hackathons, project ideas, team roles and a pitch outline. | Gemini |
| 📝 | **Document review.** Upload a CV/SOP/essay: a score for *this* opportunity, quoted lines to change with reasons, an improved version. | Gemini |
| ✅ | **Apply with Qadam.** Copy-ready answers for the official form, a document checklist, and *"I submitted it"* tracking. | — |
| 🎤 | **Interview rehearsal** and an **advisor chat** grounded in the student's real matches. | Gemini |
| 🔔 | **Email + WhatsApp reminders** 7/3/1 days before deadlines and for new matches, in the student's language. Double opt-in, one-tap unsubscribe. | Brevo + WhatsApp Cloud API |

Qadam **stops at the submit button**: portals block bots, and students stay in control of their applications.

## How it's built

Next.js 16 · React 19 · TypeScript · Gemini 3 Flash / Flash-Lite + Gemini TTS · Upstash Redis · Vercel (cron, serverless).

- **Rules decide eligibility, Gemini handles language.** A "you qualify" is never a hallucination.
- **Never stalls:** hedged Gemini requests race a second model when one is slow, model health is shared across instances, and every AI feature has a non-AI fallback.
- **Safe by default:** HMAC-signed sessions, auth + rate limits on every endpoint, SSRF-safe link reading, consent + email confirmation before any message.

Details: **[docs/architecture.md](docs/architecture.md)**

## Documentation

| Doc | For |
|---|---|
| [docs/user-guide.md](docs/user-guide.md) | Students: every feature, step by step |
| [docs/architecture.md](docs/architecture.md) | Judges and developers: agents, Gemini usage, storage, security |
| [docs/api.md](docs/api.md) | Every endpoint |
| [docs/deploy.md](docs/deploy.md) | Deploying, environment variables, email/WhatsApp setup, troubleshooting |
| [docs/testing.md](docs/testing.md) | Unit + end-to-end tests and the latest results |
| [scripts/demo-script.md](scripts/demo-script.md) | The 3-minute demo |

## Run it locally

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY (free at aistudio.google.com/apikey)
npm run dev                  # http://localhost:3000
```

```bash
npm test                                    # 53 unit/integration tests
npm run typecheck
BASE=http://localhost:3000 npm run e2e      # full browser journey (needs Playwright + Chromium)
```

Every environment variable is optional and only upgrades a fallback: see [docs/deploy.md](docs/deploy.md).

## Honesty note

Live listings come from public feeds and student-shared posts. Qadam labels them (*Live today*, *Shared by N students*),
links the original, and asks students to confirm details on the official page. Curated deadlines carry the last known date.
