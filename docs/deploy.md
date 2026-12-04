# Deploy and configure

Qadam runs on Vercel's free (Hobby) plan. Every setting below is optional: without it,
Qadam falls back to something simpler and keeps working. `/health` on your deployment
shows what is on, what is off, and how to fix it.

## 1. Deploy

1. Push this repo to GitHub.
2. Go to **vercel.com/new**, import the repo, keep the detected **Next.js** settings and press **Deploy**.
3. After every change to environment variables: **Deployments → latest → ⋯ → Redeploy**.

## 2. Settings (Vercel → Project → Settings → Environment Variables)

| Variable | Needed for | How to get it |
|---|---|---|
| `GEMINI_API_KEY` | All AI: voice, CV reading, post checking, plans, reviews, drafts, chat, speech | **aistudio.google.com/apikey** → *Create API key*. Free. Leave key restrictions at *None* or allow the *Generative Language API*. |
| `AUTH_SECRET` | Signing session cookies (required in production) | Any long random string, e.g. `openssl rand -base64 32` |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Shared, durable storage | Vercel → **Storage → Create → Upstash (Redis)** → connect to the project; both variables are added for you. Pick the **Mumbai (ap-south-1)** region: functions run in `bom1` (see `vercel.json`), and every request makes several Redis calls |
| `CRON_SECRET` | Locking the daily job to Vercel's scheduler | Any long random string |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_EMAIL`, `SMTP_APP_PASSWORD` | Email through Gmail (or any SMTP server) | See *Email reminders* below. Used instead of Brevo when set |
| `BREVO_API_KEY`, `REMINDER_FROM_EMAIL` | Email through Brevo | See *Email reminders* below |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEMPLATE` | WhatsApp reminders | See *WhatsApp reminders* below |
| `WHATSAPP_ENABLED` | Turning WhatsApp on | `1` to enable. Off by default: numbers aren't verified yet, so use it only for a pilot with known numbers |
| `ADMIN_EMAILS` | Approving shared posts at `/admin/community` | Comma-separated addresses. With none set, a shared post is only shown to the student who shared it |
| `CONTACT_EMAIL` | The privacy contact shown on `/privacy` | Any address you read |
| `AI_DAILY_BUDGET` | Gemini calls per student per day across all AI features | Default 250 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Sign in with Google" (email sign-in works without it) | Google Cloud Console → Credentials → OAuth client (Web). Redirect URI: `https://<your-domain>/api/auth/google/callback` |
| `APP_URL` | Links inside reminders | Your public URL. Defaults to Vercel's production URL |
| `GEMINI_MODEL`, `GEMINI_TTS_MODEL` | Pinning a model (not recommended) | Leave empty: Qadam picks and fails over automatically |
| `WHATSAPP_TEMPLATE_LANG`, `WHATSAPP_API_VERSION` | WhatsApp details | Defaults `en` and `v23.0` |

## 3. Email reminders (Gmail or Brevo, free, about 10 minutes)

Pick one. If both are set, Gmail SMTP is used.

### Option A: Gmail SMTP

1. Use a Gmail account made for the app (e.g. `qadam.app@gmail.com`), not a personal one: students will see it as the sender.
2. Turn on **2-Step Verification** for it (Google Account → Security).
3. Google Account → Security → **App passwords** → create one named "Qadam". Copy the 16 letters.
4. In Vercel add `SMTP_HOST` = `smtp.gmail.com`, `SMTP_PORT` = `587`, `SMTP_EMAIL` = the Gmail address,
   `SMTP_APP_PASSWORD` = the app password (spaces are fine). Mark the password **Sensitive**. Redeploy.

Keep the app password out of chats, screenshots and the repo. If it leaks, delete it under App passwords and make a new one.
Gmail sends about 500 emails a day from one account.

### Option B: Brevo

1. Create a free account at **brevo.com**.
2. **Senders, Domains & Dedicated IPs → Senders → Add a sender**: enter your Gmail and click the link Brevo emails you. No domain needed.
3. Your name (top right) → **SMTP & API → API Keys → Generate a new API key**.
4. Add `BREVO_API_KEY` = the key and `REMINDER_FROM_EMAIL` = the verified Gmail. Redeploy.

Students who sign in with email get a confirmation email first; reminders start once they tap its link.
Brevo's free plan sends 300 emails a day.

## 4. WhatsApp reminders (Meta WhatsApp Cloud API, about 20 minutes plus template review)

> Off unless `WHATSAPP_ENABLED=1`. Qadam doesn't yet verify that a number belongs to the student
> (that needs an approved authentication template), so keep it to a pilot with numbers you know.

1. **developers.facebook.com → My Apps → Create App → Business**, then add the **WhatsApp** product.
2. **WhatsApp → API Setup**: copy the **Phone number ID**. Under *To*, add and verify the numbers that should receive messages (up to 5 while the app uses Meta's test number).
3. A token that doesn't expire: **business.facebook.com → Settings → Users → System users → Add** (Admin) → *Assign assets* (your app, full control) → **Generate token** with `whatsapp_business_messaging` and `whatsapp_business_management`.
4. **WhatsApp Manager → Message templates → Create**: category **Utility**, name `qadam_reminder`, language English, body:
   ```
   Assalam o alaikum {{1}}! Qadam reminder: {{2}}
   ```
   Submit and wait for approval.
5. Add `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` and `WHATSAPP_TEMPLATE=qadam_reminder`. Redeploy.

Without a template, WhatsApp only delivers to students who messaged the business number in the last 24 hours.
To message any student, add a real business phone number to the app (Meta business verification).

## 5. Verify

1. Open `https://<your-domain>/health`. Everything you configured should say **OK**.
2. Sign in, finish onboarding, open **Reminders**, turn a channel on, tick consent, **Save**, and press **Send me a test now**.
3. Run the end-to-end suite against the deployment (see [testing.md](testing.md)):
   ```bash
   BASE=https://<your-domain> npm run e2e
   ```

## Troubleshooting

| `/health` says | Fix |
|---|---|
| Gemini: *Requests … are blocked* | The key has restrictions. Create a new key at aistudio.google.com/apikey and replace it in Vercel. |
| Gemini: *API key not valid* | Re-copy the key without spaces or quotes. |
| Gemini: *quota / 429* (*Gemini quota*) | Free-tier limit; wait a minute. Qadam falls back to its offline advisor meanwhile. For a demo or real users, link a billing account to the key's Google Cloud project (aistudio.google.com/apikey shows the project): limits rise a lot, Google Search grounding turns on, and Flash-Lite costs cents per thousand requests. |
| Google Search (fact-checker): *Last search failed … 429* | The free tier gives this key no Google Search grounding quota. Fact-checks still work using Google News. To turn grounding on: Google Cloud console → the project your Gemini key belongs to → **Billing** → link a billing account (aistudio.google.com/apikey shows the project). |
| Storage: *Serverless /tmp* | Add Upstash Redis (step 2) so data is shared between instances. |
| Email: *SMTP 535 … wrong email or app password* | `SMTP_APP_PASSWORD` must be an app password for the `SMTP_EMAIL` account, not the normal Gmail password; 2-Step Verification must be on. |
| Email: *SMTP ETIMEDOUT / ECONNECTION* | Check `SMTP_HOST` and `SMTP_PORT` (Gmail: `smtp.gmail.com`, `587`). |
| Email: *Brevo HTTP 401* in a test send | Wrong `BREVO_API_KEY`. |
| Email: *Brevo HTTP 400 … sender* | `REMINDER_FROM_EMAIL` isn't a verified Brevo sender. |
| WhatsApp: *HTTP 401 / 190* | Token expired; use a system-user token (step 3). |
| WhatsApp: *131030 recipient not in allowed list* | Add the number under *To* in API Setup. |
| WhatsApp: *132001 template does not exist* | Template name or language doesn't match, or it isn't approved yet. |
