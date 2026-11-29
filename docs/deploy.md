# Deploy Qadam to Vercel

A fresh deployment, with Gemini drafting and the Advisor chatbot turned on, takes about 3 minutes.

## 1. Push to GitHub

If this repo isn't on GitHub yet, create a new empty repo at https://github.com/new, then from the repo root:

```bash
git branch -M main
git remote add origin https://github.com/<your-user>/qadam.git
git push -u origin main
```

## 2. Import on Vercel

1. Open https://vercel.com/new
2. Select the `qadam` repo
3. Framework preset: **Next.js** (detected)
4. Build & Install commands: leave the defaults (Qadam's `vercel.json` sets them)
5. Click **Deploy**

Vercel gives you a URL within a minute.

## 3. Add the Gemini API key

Live AI drafting + the in-app Advisor chatbot both need `GEMINI_API_KEY`.

Get a free key: https://ai.google.dev → *Get API key*. No credit card required.

From the dashboard: **Project → Settings → Environment Variables**:

| Name | Value | Environments |
|---|---|---|
| `GEMINI_API_KEY` | your `AIza…` key | Production, Preview, Development |

Save, then open **Deployments → latest → ⋯ → Redeploy**.

From the CLI:

```bash
npx vercel env add GEMINI_API_KEY
# paste the key when prompted, pick all three environments
npx vercel --prod
```

## 4. Verify

- Open the deployed URL.
- Sign in → open any opportunity.
- The model chip under the title should read **Written by Google Gemini**, not *Offline template draft*.
- The **Ask Qadam** button bottom-right should answer, not show the "chat is offline" banner.

## 5. Daily cron

`vercel.json` already schedules the daily discovery + auto-apply sweep at **06:00 UTC** (`/api/cron`). No action needed; Vercel enables crons on the next successful deploy.

## Troubleshooting

- **Vercel blocked a commit author email**: in Vercel → Settings → Git, confirm that the email on your git commits is on the allow-list. If you've switched Google accounts, add the new email there and on GitHub (Settings → Emails).
- **Gemini 403**: the key is wrong, restricted to a different Google Cloud project, or the free tier has been paused. Create a new key from https://ai.google.dev.
- **Build out-of-memory**: not expected on Vercel Hobby with this app. If it happens, open an issue.
