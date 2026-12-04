# Qadam (قدم): submission writeup

**Live:** https://qadam-five-hazel.vercel.app (press **✨ Try the demo** on the sign-in page, no account needed)

## One line
Qadam is an AI agent that does a counsellor's job for Pakistani students: it finds scholarships, internships and hackathons they actually qualify for, catches scam posts, and plans every application to the deadline, in English, Urdu or Roman Urdu.

## The problem
Pakistani students find opportunities in Instagram reels, WhatsApp forwards and LinkedIn posts. The posts are in English, full of jargon, often already closed, and often scams that ask for a "processing fee" through JazzCash. Most students can't afford a counsellor, and many don't think in English. Good students miss deadlines they qualified for, and some lose money to fake scholarships.

## What Qadam does
- **4-tap start.** Level, field, CGPA, city, goal. Or talk to it, or upload a CV. Matches appear right away.
- **Six agents doing real work, shown live.** Scout finds live listings, Curator cleans and removes duplicates, Matcher checks eligibility with a rules engine, Strategist ranks and plans, Scribe plans the personal statement from the student's real facts (it never writes the essay for them, because panels reject AI-written statements), and Courier builds a PDF application pack. The crew trace shows each step with real numbers.
- **An agent you can give a goal.** *"Germany mein fully funded masters dhoondo aur plan bana do."* Gemini picks its own steps from 14 tools: search, eligibility, fact-check, plans, document review, reminders.
- **A scam checker.** Paste any post. Qadam checks it for scam patterns, compares it with programmes it has verified, follows the link, opens the page, and searches Google. A JazzCash fee scam scores 0/100. A fake link scores "suspicious". Chevening is verified at 95/100. Unverified posts never reach the shared feed.
- **Apply with confidence.** A dated prep plan to each deadline, a statement plan in the student's own facts, CV/SOP review, interview practice, and a *My applications* tracker.
- **It keeps working.** Every day the agent looks again and sends email reminders 7, 3 and 1 day before each deadline.

## Why not just ask ChatGPT?
ChatGPT waits for you to ask and can't check whether a post is real. Qadam finds opportunities on its own from live sources, checks eligibility with rules instead of guessing, verifies every post before it recommends it, remembers your profile and applications, and reminds you before deadlines. It's built for Pakistan: HEC, domicile, CGPA, JazzCash scams, Urdu and Roman Urdu.

## Built with
Google Gemini (agent with function calling, CV reading, voice, Google Search grounding for fact-checks), Next.js 16, React 19, TypeScript, Upstash, Vercel. Real sign-in with hashed passwords and signed sessions. 100 unit tests and 96 end-to-end checks pass on the live site.

## What's next
WhatsApp reminders (built, waiting for a WhatsApp Business number), more Pakistani sources (HEC, provincial endowment funds), and partnerships with universities' career offices.
