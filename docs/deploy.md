# Deploy to Vercel in 90 seconds

1. Install the CLI once: `npm i -g vercel`
2. From the repo root: `vercel --prod`
3. Vercel reads `vercel.json`, detects Next.js, builds and hosts.
4. Optional — to turn on live Claude Sonnet drafting:
   `vercel env add ANTHROPIC_API_KEY` (paste the key from console.anthropic.com).
   Then `vercel --prod` again. The UI starts showing "Written by Claude Sonnet".
5. The free tier is enough for the hackathon.

If you prefer the web UI: push to GitHub, import the repo at vercel.com/new,
accept defaults, click Deploy. Set `ANTHROPIC_API_KEY` under Settings → Environment Variables.

The build uses Next.js 16 with Turbopack and succeeds on Vercel's Node 22 runtime.
