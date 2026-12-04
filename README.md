# Qadam · قدم

> **Qadam** means *step* in Urdu. It's an **AI agent** that works for Pakistani students like the
> counsellor they can't afford: it **talks with them in their own language**, finds the
> scholarships, internships and hackathons they actually qualify for, **fact-checks the posts they
> see on Instagram, LinkedIn and WhatsApp (catching scams)**, gives each application a dated plan the student follows in their own words, and
> **keeps working while they're away**, messaging them when it finds something or a deadline is close.

**Live:** https://qadam-five-hazel.vercel.app · **Status:** [/health](https://qadam-five-hazel.vercel.app/health) · Built for the **Google DevFest Builtathon** with **Google Gemini**.

## Why not just ask ChatGPT?

| | ChatGPT | Qadam |
|---|---|---|
| **Who starts?** | You ask, every time | It finds matches and **messages you first** (WhatsApp / email) |
| **Deadlines** | Often out of date | Today's live listings, swept daily |
| **"Do I qualify?"** | Can guess wrong | A rules engine checks your CGPA, degree, domicile |
| **Scam posts** | No warning | Fact-checked with Google; every scam one student finds warns everyone (**scam shield**) |
| **Remembers you** | Starts over | Tracks every application and plan |
| **Setup** | A long prompt | 4 taps, in Urdu, Roman Urdu, Punjabi or English |

## The problem

- Opportunities reach Pakistani students as **social posts and forwards**, not official lists: scattered, in English, often closed, sometimes fake.
- Eligibility is confusing (CGPA bars, degree level, **provincial domicile** quotas), so students skip what they'd win or waste weeks on what they can't.
- A counsellor costs money most families don't have, and many students **think in Urdu or Punjabi**, not English.

## Why it's an agent, not a chatbot

| | What the agent does | How |
|---|---|---|
| 🧠 | **Decides its own steps.** *"Find me a fully funded master's in Germany and plan it"* → it searches, checks eligibility, fact-checks, makes the plan, and remembers what matters, choosing among **14 tools** step by step. Every step streams live in the agent console. | Gemini function calling (multi-step loop, parallel tool calls) |
| 🛡️ | **Fact-checks before it recommends.** Scam patterns (fees, "100% guaranteed", WhatsApp-only, CNIC requests), Qadam's verified list, where the link really goes, the official page, **Google Search** for the official programme and deadline (Google News when Search grounding has no quota), then a Gemini judge. Scams never reach the feed. | Gemini + Google Search grounding + rules |
| ⏰ | **Acts on its own every day.** For each student: new strong matches → plan prepared; started-but-not-submitted with a deadline close → a nudge; then **one message in their language** by email/WhatsApp. Everything it did is logged on their feed. | Vercel cron + Gemini |
| 📒 | **Remembers.** Notes about the student (worries, preferences) and every action, used in later conversations and daily runs. | Per-student memory in Redis |

## What Qadam does

| | Feature | Powered by |
|---|---|---|
| ⚡ | **4-tap onboarding** (about 30 seconds) on a phone, then an instant reveal: how many opportunities you qualify for, how many are fully funded, what closes this month. Or **talk** in Urdu, Punjabi, Roman Urdu or English: Qadam listens patiently (no cutting in), fills the profile live and replies **out loud**. Or upload a CV. | Gemini (speech, PDFs, images) + Gemini TTS |
| 📲 | **Check a post.** Screenshot, link or text from Instagram/LinkedIn/WhatsApp → *"you can apply"* or *"not for you, because…"* in your language, **plus a live fact-check (real, suspicious or fake, with Google sources) and scam rules** (fees, agents, "guaranteed", money apps); a post that doesn't say who can apply gets *"check the official page"*. Installed on a phone, Qadam sits in the **Share** menu. | Gemini vision + Google Search + rules |
| 👥 | **Community feed.** Checked posts reach other students once an admin approves them; students can report a listing, and three reports hide it. | — |
| 🔎 | **Live discovery** daily, de-duplicated and ranked by a **deterministic matcher** that explains every score, checks age, gender, domicile and English rules, and marks listings that don't say who can apply as *check first*. Curated listings show the date they were last verified. | Rules (no AI guessing) |
| 🤖 | **Agent pipeline** (Scout → Curator → Matcher → Strategist → Scribe) runs daily and from *Refresh my matches*. | Gemini for planning |
| 🗓️ | **Prepare me fully.** A dated plan to the deadline, a **statement plan** (what each paragraph needs, from the student's real facts), and pointers for each application question. Qadam coaches; it doesn't write the essay. For hackathons: ideas, team roles and a pitch outline. | Gemini |
| 📝 | **Document review.** Upload a CV/SOP/essay: a score for *this* opportunity, quoted lines to change with reasons, and what's missing. | Gemini |
| ✅ | **Apply with Qadam.** Your details ready to copy into the official form, the papers Pakistani forms ask for, an **.ics calendar** file, a **WhatsApp share** link, and status tracking (submitted → interview → result). | — |
| 💬 | **Ask Qadam**: the agent console. Type, speak or attach a screenshot/CV; watch each step it takes. | Gemini function calling |
| 🎤 | **Interview rehearsal** with questions about the student's own application, and an **advisor chat** grounded in their confirmed matches. | Gemini |
| 🔔 | **Email reminders** 7/3/1 days before deadlines and for new matches, in the student's language. Double opt-in, one-tap unsubscribe. WhatsApp is built but **off by default** (`WHATSAPP_ENABLED=1`) until numbers are verified. | Brevo (+ WhatsApp Cloud API) |
| 🔒 | **Your data.** Download everything Qadam keeps, or delete your account, from the profile page. [Privacy](https://qadam-five-hazel.vercel.app/privacy) and [terms](https://qadam-five-hazel.vercel.app/terms) pages. Opened pages work offline. | — |

Qadam **never submits or writes an application**: portals need the student's own account, panels look for the student's own voice, and students stay in control.

## How it's built

Next.js 16 · React 19 · TypeScript · Gemini 3 Flash / Flash-Lite + Gemini TTS · Upstash Redis · Vercel (cron, serverless).

- **An agent with guardrails.** Gemini plans and calls tools; rules decide eligibility, so a "you qualify" is never a hallucination. Posts a student asks about are always fact-checked, even if the model would skip it. Reminders need the student's yes.
- **Rules decide eligibility, Gemini handles language.**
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
npm test                                    # unit/integration tests
npm run typecheck
BASE=http://localhost:3000 npm run e2e      # full browser journey (needs Playwright + Chromium)
```

Every environment variable is optional and only upgrades a fallback: see [docs/deploy.md](docs/deploy.md).

## Honesty note

Live listings come from public feeds and student-shared posts. Qadam labels them (*Live today*, *Shared by N students*),
links the original, and asks students to confirm details on the official page. Curated deadlines carry the last known date.
