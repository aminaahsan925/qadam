# Qadam · قدم

> **Qadam** means *step* in Urdu. It's the opportunity counsellor every Pakistani student
> deserves but can't afford: it **talks with them in their own language**, finds the
> scholarships, internships and hackathons they actually qualify for, **checks the posts they
> see on Instagram, LinkedIn and WhatsApp** (including scam warnings), gives each application a dated
> plan the student follows in their own words, and **reminds them before deadlines**.

**Live:** https://qadam-five-hazel.vercel.app · **Status:** [/health](https://qadam-five-hazel.vercel.app/health) · Built for the **Google DevFest Builtathon** with **Google Gemini**.

## The problem

- Opportunities reach Pakistani students as **social posts and forwards**, not official lists: scattered, in English, often closed, sometimes fake.
- Eligibility is confusing (CGPA bars, degree level, **provincial domicile** quotas), so students skip what they'd win or waste weeks on what they can't.
- A counsellor costs money most families don't have, and many students **think in Urdu or Punjabi**, not English.

## What Qadam does

| | Feature | Powered by |
|---|---|---|
| 🎙️ | **Voice-first onboarding** in Urdu, Punjabi, Roman Urdu or English (or mixed). Hands-free: Qadam listens, fills the profile live, replies with empathy **out loud**, and listens again. Or upload a CV, or type. | Gemini (speech, PDFs, images) + Gemini TTS |
| 📲 | **Check a post.** Screenshot, link or text from Instagram/LinkedIn/WhatsApp → *"you can apply"*, *"not for you, because…"* or *"check the official page"* in your language, with a **scam check** (fees, agents, "guaranteed", money apps). Installed on a phone, Qadam sits in the **Share** menu. | Gemini vision + rules |
| 👥 | **Community feed.** Checked posts reach other students once an admin approves them; students can report a listing, and three reports hide it. | — |
| 🔎 | **Live discovery** daily, de-duplicated and ranked by a **deterministic matcher** that explains every score, checks age, gender, domicile and English rules, and marks listings that don't say who can apply as *check first*. Curated listings show the date they were last verified. | Rules (no AI guessing) |
| 🤖 | **Agent pipeline** (Scout → Curator → Matcher → Strategist → Scribe) runs daily and from *Refresh my matches*. | Gemini for planning |
| 🗓️ | **Prepare me fully.** A dated plan to the deadline, a **statement plan** (what each paragraph needs, from the student's real facts), and pointers for each application question. Qadam coaches; it doesn't write the essay. For hackathons: ideas, team roles and a pitch outline. | Gemini |
| 📝 | **Document review.** Upload a CV/SOP/essay: a score for *this* opportunity, quoted lines to change with reasons, and what's missing. | Gemini |
| ✅ | **Apply with Qadam.** Your details ready to copy into the official form, the papers Pakistani forms ask for, an **.ics calendar** file, a **WhatsApp share** link, and status tracking (submitted → interview → result). | — |
| 🎤 | **Interview rehearsal** with questions about the student's own application, and an **advisor chat** grounded in their confirmed matches. | Gemini |
| 🔔 | **Email reminders** 7/3/1 days before deadlines and for new matches, in the student's language. Double opt-in, one-tap unsubscribe. WhatsApp is built but **off by default** (`WHATSAPP_ENABLED=1`) until numbers are verified. | Brevo (+ WhatsApp Cloud API) |
| 🔒 | **Your data.** Download everything Qadam keeps, or delete your account, from the profile page. [Privacy](https://qadam-five-hazel.vercel.app/privacy) and [terms](https://qadam-five-hazel.vercel.app/terms) pages. Opened pages work offline. | — |

Qadam **never submits or writes an application**: portals need the student's own account, panels look for the student's own voice, and students stay in control.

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
npm test                                    # 91 unit/integration tests
npm run typecheck
BASE=http://localhost:3000 npm run e2e      # full browser journey (needs Playwright + Chromium)
```

Every environment variable is optional and only upgrades a fallback: see [docs/deploy.md](docs/deploy.md).

## Honesty note

Live listings come from public feeds and student-shared posts. Qadam labels them (*Live today*, *Shared by N students*),
links the original, and asks students to confirm details on the official page. Curated deadlines carry the last known date.
