# Turn on Qadam on WhatsApp (about 20 minutes)

Students forward any scholarship post, link or screenshot to Qadam's WhatsApp number and get back a verdict: ✅ verified, 🟠 suspicious or 🔴 likely a scam, in English, Urdu or Roman Urdu. The same number also sends deadline reminders.

You need a Facebook account. Meta's free **test number** is enough for the demo. It can message up to 5 phone numbers you add.

## 1. Create the Meta app
1. Go to **developers.facebook.com** → **My Apps** → **Create app**.
2. Choose the use case **Connect with customers through WhatsApp**, name it **Qadam**, and create it. Pick or create a business portfolio when it asks.
3. In the app's left menu, open **WhatsApp → API Setup**.

## 2. Copy three values from Meta
1. **Phone number ID**: on API Setup, under the test number. Copy it.
2. **Access token**: click **Generate access token** on API Setup. This one lasts 24 hours, which is enough for the demo. For a token that doesn't expire, see the last section.
3. **App secret**: left menu → **App settings → Basic** → **App secret** → **Show**. Copy it.
4. Still on API Setup, under **To**, click **Manage phone number list**, add your own WhatsApp number, and enter the code WhatsApp sends you.

## 3. Add them to Vercel
Vercel → your Qadam project → **Settings → Environment Variables**. Add each one for **Production**:

| Name | Value |
|---|---|
| `WHATSAPP_ENABLED` | `1` |
| `WHATSAPP_TOKEN` | the access token |
| `WHATSAPP_PHONE_ID` | the phone number ID |
| `WHATSAPP_APP_SECRET` | the app secret |
| `WHATSAPP_VERIFY_TOKEN` | make up any phrase, e.g. `qadam-hook-2026` |

Then **Deployments** → the top one → **⋯ → Redeploy**, and wait until it says Ready.

## 4. Connect the webhook
1. Back in Meta: **WhatsApp → Configuration**.
2. **Callback URL**: `https://qadam-five-hazel.vercel.app/api/whatsapp`
3. **Verify token**: the same phrase you made up.
4. Click **Verify and save**. It must turn green. If it doesn't, check the phrase matches exactly and that the redeploy finished.
5. Under **Webhook fields**, click **Manage** and subscribe to **messages**.

## 5. Try it
1. On your phone, send **Salam** to the test number. Qadam replies with how it works.
2. Forward a scam post, for example:
   *"🎓 GLOBAL EXCELLENCE SCHOLARSHIP 2027: 100% selection guaranteed for Pakistani students! Fully funded in Canada. Pay only Rs 3,000 processing fee via JazzCash. Send CNIC copy on WhatsApp 0301-2345678."*
   About 30 seconds later: **🔴 Likely a scam · 0/100** with the warning signs.
3. Send a screenshot of a real scholarship post, or the Chevening link `https://www.chevening.org/scholarships/`.

## For later: a token that doesn't expire
Meta **Business settings → Users → System users → Add** (Admin) → **Generate new token** for the Qadam app, with `whatsapp_business_messaging` and `whatsapp_business_management`. Put it in `WHATSAPP_TOKEN` and redeploy. To message any student (not just 5 test numbers), add a real business phone number in **WhatsApp → API Setup** and complete business verification.

**Never paste these values into a chat or commit them to GitHub.** They go only into Vercel.
