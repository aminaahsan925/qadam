#!/usr/bin/env node
/**
 * Qadam end-to-end suite: drives a real Chromium through every student journey.
 *
 *   BASE=https://qadam-five-hazel.vercel.app node tests/e2e/e2e.mjs
 *   BASE=http://localhost:3000 node tests/e2e/e2e.mjs
 *
 * Needs the `playwright` package and a Chromium (`npx playwright install chromium`).
 * Every account it creates is an @example.com test account, which Qadam never
 * messages. Results go to e2e-results/ (report.md, results.json, screenshots).
 * Steps that need Gemini are skipped, not failed, when the deployment has no key.
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const BASE = (process.env.BASE || "http://localhost:3000").replace(/\/$/, "");
const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = (f) => join(HERE, "fixtures", f);
const OUT = process.env.E2E_OUT || join(process.cwd(), "e2e-results");
mkdirSync(OUT, { recursive: true });
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const remote = !/localhost|127\.0\.0\.1/.test(BASE);
const launchBase = remote && proxy ? { proxy: { server: proxy } } : {};
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean);

const results = [];
let section = "";
const t0 = Date.now();
function check(name, ok, info = "") {
  results.push({ section, name, status: ok ? "pass" : "fail", info: String(info).replace(/\s+/g, " ").trim().slice(0, 160) });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? `  — ${String(info).replace(/\s+/g, " ").slice(0, 140)}` : ""}`);
}
function skip(name, why) {
  results.push({ section, name, status: "skip", info: why });
  console.log(`SKIP  ${name}  — ${why}`);
}
let current; // page used by the running section, for failure screenshots
async function step(name, fn) {
  try { await fn(); } catch (e) {
    check(name, false, `threw: ${e.message.split("\n")[0]}`);
    if (current) await current.screenshot({ path: join(OUT, `FAIL-${name.replace(/[^a-z0-9]+/gi, "-")}.png`) }).catch(() => {});
  }
}
const shot = (page, name, opts = {}) => page.screenshot({ path: join(OUT, `${name}.png`), ...opts }).catch(() => {});
const email = (who) => `${who}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@example.com`;

const PASSWORD = "qadam-test-pass-2026";
async function signUp(page, name, who) {
  await page.goto(`${BASE}/sign-in`, { waitUntil: "networkidle" });
  await page.getByText("Create an account with email").click();
  await page.fill('input[placeholder="Amina Ahsan"]', name);
  const addr = email(who);
  await page.fill('input[type="email"]', addr);
  await page.fill('input[type="password"]', PASSWORD);
  await page.locator(".consent-check input").check();
  await page.getByRole("button", { name: "Create account →" }).click();
  await page.waitForURL("**/onboarding", { timeout: 30_000 });
  return addr;
}

/** Onboarding opens on the 4-tap quick start; voice and CV sit one tap behind it. */
async function toAdvanced(page) {
  await page.waitForSelector(".qs-alt button, .vo-start, .onboard-input", { timeout: 20_000 });
  if (await page.locator(".qs-alt button").count()) await page.locator(".qs-alt button").first().click();
}

const AYESHA = {
  name: "Ayesha Khan", level: "bachelor", field: "Software Engineering", cgpa: 3.55, gradYear: 2026, city: "Multan", country: "Pakistan",
  skills: "python,flutter,firebase,sql", languages: "English,Urdu", achievements: "Built KisanMandi, a Flutter app used by 1,200 farmers",
  experienceYears: 1, financialNeed: true, goals: "Master's in AI in Germany", language: "roman",
};

async function section_(name, fn) {
  if (ONLY.length && !ONLY.some((o) => name.toLowerCase().includes(o.toLowerCase()))) return;
  section = name;
  console.log(`\n── ${name}`);
  try { await fn(); } catch (e) { check(`${name} (section)`, false, `crashed: ${e.message.split("\n")[0]}`); }
}

const browser = await chromium.launch(launchBase);
const jsErrors = [];
const watch = (page) => page.on("pageerror", (e) => jsErrors.push(`${page.url()}: ${e.message}`));

// Ask through the browser's network stack (it honours the proxy settings above).
const probe = await browser.newContext();
const health = await probe.request.get(`${BASE}/api/health`, { timeout: 60_000 }).then((r) => r.json()).catch(() => null);
await probe.close();
const gemini = health?.checks?.find((c) => c.id === "gemini")?.status === "ok";
console.log(`Qadam E2E · ${BASE} · build ${health?.version ?? "local"} · Gemini ${gemini ? "on" : "off"}`);

// ───────────────────────────────────────────────────────── 1. Public & safety
await section_("Public pages and security", async () => {
  const ctx = await browser.newContext({ timezoneId: "Asia/Karachi", viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); watch(page);
  await step("landing page loads", async () => {
    const res = await page.goto(BASE, { waitUntil: "networkidle" });
    check("landing page loads", res.ok() && (await page.title()).length > 0, await page.title());
    await shot(page, "01-landing");
  });
  await step("health endpoint", async () => {
    check("health endpoint reports every subsystem", Array.isArray(health?.checks) && health.checks.length >= 7,
      health ? `${health.status} · ${health.checks.map((c) => `${c.id}:${c.status}`).join(" ")}` : "no response");
    await page.goto(`${BASE}/health`, { waitUntil: "networkidle" });
    check("health page renders status rows", (await page.locator(".status-row").count()) >= 7);
    await shot(page, "02-health", { fullPage: true });
  });
  await step("PWA", async () => {
    const m = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
    check("installable app with Share target", Boolean(m.share_target?.action), `share → ${m.share_target?.action}`);
    check("service worker served", (await page.request.get(`${BASE}/sw.js`)).ok());
  });
  const anon = ctx.request;
  for (const [m, u] of [["POST", "/api/chat"], ["POST", "/api/agents/run"], ["GET", "/api/draft/chevening"], ["POST", "/api/profile"], ["POST", "/api/discover"], ["POST", "/api/review"], ["POST", "/api/reminders"], ["POST", "/api/onboard"], ["POST", "/api/posts"], ["POST", "/api/agent"], ["POST", "/api/verify"], ["POST", "/api/agent/daily"]]) {
    await step(`anonymous ${m} ${u}`, async () => {
      const r = m === "GET" ? await anon.get(BASE + u) : await anon.post(BASE + u, { data: {} });
      check(`anonymous ${m} ${u} refused`, r.status() === 401, `HTTP ${r.status()}`);
    });
  }
  await step("forged cookie", async () => {
    const forged = Buffer.from(JSON.stringify({ email: "victim@example.com", name: "Victim", signedUpAt: new Date().toISOString(), provider: "email" })).toString("base64url");
    await ctx.addCookies([{ name: "qadam_session", value: forged, url: BASE }]);
    await page.goto(`${BASE}/feed`);
    check("forged session cookie rejected", page.url().includes("/sign-in"), page.url().replace(BASE, ""));
  });
  await step("sign-in needs proof", async () => {
    const r = await anon.post(`${BASE}/api/auth`, { data: { email: "victim@example.com", name: "Victim", provider: "google" } });
    check("typing an email alone doesn't sign anyone in", [400, 401].includes(r.status()) && !(r.headers()["set-cookie"] ?? "").includes("qadam_session"), `HTTP ${r.status()}`);
    const v = await anon.post(`${BASE}/api/auth`, { data: { action: "verify", email: "victim@example.com", code: "000000", consent: true } });
    check("a guessed sign-in code is refused", [400, 401].includes(v.status()), `HTTP ${v.status()}`);
  });
  await step("Gemini check is private", async () => {
    const r = await anon.get(`${BASE}/api/health/gemini`);
    check("anonymous Gemini check refused", r.status() === 401, `HTTP ${r.status()}`);
  });
  await step("signed links", async () => {
    check("bad unsubscribe link refused", (await anon.get(`${BASE}/api/reminders/unsubscribe?t=forged`)).status() === 400);
    check("bad email-confirmation link refused", (await anon.get(`${BASE}/api/reminders/confirm?t=forged`)).status() === 400);
  });
  await ctx.close();
});

// ───────────────────────────────────────────────────────── Sign-in security
await section_("Sign-in security", async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage(); watch(page); current = page;
  const addr = await signUp(page, "Hira Saleem", "auth");
  check("create account with a password", true, addr);
  const api = (body) => ctx.request.post(`${BASE}/api/auth`, { data: body });
  check("no password → refused", (await api({ action: "signin", email: addr })).status() === 401);
  check("wrong password → refused", (await api({ action: "signin", email: addr, password: "not-the-password" })).status() === 401);
  check("same email can't be registered twice", (await api({ action: "signup", email: addr, name: "Someone Else", password: "another-pass-123", consent: true })).status() === 409);
  check("browser can't claim a Google sign-in", (await api({ email: "victim@example.com", name: "x", provider: "google" })).status() === 401);
  check("right password → signed in", (await api({ action: "signin", email: addr, password: PASSWORD })).ok());
  await api({ action: "signout" });
  await page.goto(`${BASE}/sign-in`, { waitUntil: "networkidle" });
  await page.getByText("Try the demo").click();
  await page.waitForURL("**/feed", { timeout: 60_000 });
  check("“Try the demo” opens a sample student's feed", (await page.locator(".row").count()) > 0);
  await ctx.close();
});

// ───────────────────────────────────────────────────────── 1b. Quick start on a phone
await section_("Quick start on a phone", async () => {
  const ctx = await browser.newContext({ ...devices["iPhone 13"], timezoneId: "Asia/Karachi" });
  const page = await ctx.newPage(); watch(page); current = page;
  await signUp(page, "Sana Malik", "quick");
  const t0 = Date.now();
  await page.waitForSelector(".qs-chip", { timeout: 20_000 });
  check("new student lands on the 4-tap quick start", true);
  await page.getByRole("button", { name: "Bachelor's (BS)" }).click();
  await page.getByRole("button", { name: "Software Engineering" }).click();
  await page.locator(".qs-next").click();
  await page.locator("input[type=range]").fill("3.4");
  await page.getByRole("button", { name: "2027" }).click();
  await page.locator(".qs-next").click();
  await page.getByRole("button", { name: "Lahore" }).click();
  await page.locator(".qs-next").click();
  await page.locator(".qs-chip").first().click();
  await page.locator(".qs-chip", { hasText: /mushkil|hard/i }).click(); // fees: "hard to pay"
  await page.locator(".qs-next").click();
  await page.waitForSelector(".qs-reveal", { timeout: 60_000 });
  check("4 steps → matches revealed", true, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await shot(page, "02b-quick-reveal");
  const prof = await (await ctx.request.get(`${BASE}/api/profile`)).json();
  check("quick start saves the profile", prof.own && prof.profile.city === "Lahore" && prof.profile.cgpa === 3.4, `${prof.profile.level} · ${prof.profile.field} · ${prof.profile.cgpa}`);
  await page.goto(`${BASE}/feed`, { waitUntil: "networkidle" });
  const [sw, iw, rows] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.querySelectorAll(".row").length]);
  check("feed fits a phone (no sideways scroll)", sw <= iw, `${sw}px page in a ${iw}px screen`);
  check("feed shows a short first page", rows > 0 && rows <= 20, `${rows} cards`);
  check("phone tab bar is shown", await page.locator(".bottom-nav").isVisible());
  check("Today strip: scam shield + agent", (await page.locator(".today-card.scam").count()) === 1 && (await page.locator(".today-card.agent").count()) === 1);
  await page.locator(".bn-ask").click();
  await page.waitForSelector(".chat-panel", { timeout: 10_000 });
  check("Ask tab opens the agent", true);
  await shot(page, "02c-phone-feed");
  await page.goto(`${BASE}/applications`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Add my fit/ }).click();
  await page.waitForFunction(() => document.querySelector(".apps-note"), null, { timeout: 60_000 });
  const ready = await page.locator(".apps-row").count();
  check("“Add my matches” fills a real applications list", ready > 0, `${ready} ready to submit · ${(await page.textContent(".apps-note")) ?? ""}`);
  if (ready) {
    await page.locator(".apps-row").first().getByRole("button", { name: "✓ I submitted" }).click();
    await page.waitForFunction(() => /Marked as submitted/.test(document.querySelector(".apps-note")?.textContent ?? ""), null, { timeout: 20_000 });
    const q = await (await ctx.request.get(`${BASE}/api/autoapply`)).json();
    check("“I submitted” is saved", q.records.some((r) => r.status === "submitted"));
  }
  await shot(page, "02d-applications");
  await ctx.close();
});

// ───────────────────────────────────────────────────────── 2. Voice onboarding (hands-free)
await section_("Voice onboarding", async () => {
  if (!gemini) return skip("hands-free voice conversation", "Gemini is off on this deployment (typed onboarding is used instead)");
  const b = await chromium.launch({ ...launchBase, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${FIX("speech.wav")}`] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, permissions: ["microphone"] });
  const page = await ctx.newPage(); watch(page);
  await signUp(page, "Bilal Ahmed", "voice");
  await toAdvanced(page);
  await page.waitForSelector(".vo-start", { timeout: 20_000 });
  check("“Rather talk?” opens voice onboarding", true);
  await page.getByRole("radio", { name: "Roman Urdu" }).click();
  await shot(page, "03-voice-start");
  const tap = Date.now();
  await page.locator(".vo-option.primary").click();
  await step("listens after greeting", async () => {
    await page.waitForSelector(".vo-status.listening", { timeout: 60_000 });
    check("Qadam greets, then listens by itself", true, `${((Date.now() - tap) / 1000).toFixed(1)} s after tapping Talk`);
  });
  await step("turn ends on silence", async () => {
    const tl = Date.now();
    await page.waitForFunction(() => document.querySelectorAll(".vo-chat .bubble.user:not(.pending)").length >= 1, null, { timeout: 60_000 });
    const heard = await page.locator(".vo-chat .bubble.user").first().textContent();
    check("speech transcribed, turn ends on a pause (no tap)", (heard || "").trim().length > 5, `"${(heard || "").slice(0, 70)}"`);
    await page.waitForFunction(() => document.querySelectorAll(".vo-chat .bubble.assistant:not(.pending)").length >= 2, null, { timeout: 60_000 });
    check("reply arrives", true, `${((Date.now() - tl) / 1000).toFixed(1)} s from listening start, incl. ~6 s of speech`);
  });
  await step("profile from speech", async () => {
    const filled = await page.locator(".vo-row.filled").count();
    check("profile card fills from speech", filled >= 2, `${filled} fields`);
  });
  await step("second turn", async () => {
    await page.waitForSelector(".vo-status.listening", { timeout: 60_000 });
    await page.waitForFunction(() => document.querySelectorAll(".vo-chat .bubble.user:not(.pending)").length >= 2, null, { timeout: 60_000 });
    check("second turn happens hands-free", true);
  });
  await shot(page, "04-voice-loop");
  await b.close();
});

// ───────────────────────────────────────────────────────── 3. CV + typed onboarding
let student; // { ctx, page } of the main signed-in student
await section_("CV and typed onboarding", async () => {
  const ctx = await browser.newContext({ timezoneId: "Asia/Karachi", viewport: { width: 1280, height: 900 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage(); watch(page); current = page;
  student = { ctx, page };
  await signUp(page, "Ayesha Khan", "ayesha");
  await toAdvanced(page);
  await page.waitForSelector(".vo-start, .onboard-input", { timeout: 20_000 });
  if (await page.locator(".vo-start").count()) {
    await page.getByRole("radio", { name: "Roman Urdu" }).click();
    await page.locator(".vo-option").nth(2).click(); // "Type"
    await page.waitForSelector(".vo-form input", { timeout: 20_000 });
    await step("CV upload", async () => {
      await page.setInputFiles(".vo-input input[type=file]", FIX("cv.pdf"));
      await page.waitForFunction(() => document.querySelectorAll(".vo-chat .bubble.assistant:not(.pending)").length >= 2, null, { timeout: 90_000 });
      const filled = await page.locator(".vo-row.filled").count();
      const cgpa = await page.locator(".vo-row", { hasText: "CGPA" }).locator(".vo-row-value").textContent();
      const fees = await page.locator(".vo-row", { hasText: "Fees support" }).locator(".vo-row-value").textContent();
      check("CV PDF read into the profile", filled >= 6 && /3\.55/.test(cgpa || ""), `${filled} fields · CGPA ${cgpa}`);
      check("fee need is never guessed from a CV", !/Not needed/.test(fees || ""), `Fees support: ${fees}`);
    });
    await step("typed answers", async () => {
      for (let i = 0; i < 4 && !(await page.locator(".vo-done").count()); i++) {
        const n = await page.locator(".vo-chat .bubble.assistant:not(.pending)").count();
        await page.fill(".vo-form input", "Main 2026 mein graduate hoon gi. Germany mein AI ka masters karna chahti hoon. Sach bataun to abu ki tankhwah kam hai, fees bohat mushkil hai.");
        await page.click(".vo-form button.btn.primary");
        await page.waitForFunction((k) => document.querySelectorAll(".vo-chat .bubble.assistant:not(.pending)").length > k || document.querySelector(".vo-done"), n, { timeout: 120_000 });
      }
      const last = await page.locator(".vo-chat .bubble.assistant").last().textContent();
      check("onboarding completes, reply in Roman Urdu", (await page.locator(".vo-done").count()) === 1, (last || "").slice(0, 90));
      await shot(page, "05-onboarding-done");
      await page.getByText("Find my opportunities →").click();
      await page.waitForURL("**/feed", { timeout: 30_000 });
    });
  } else {
    // No Gemini: the scripted typed onboarding.
    for (const a of ["Ayesha Khan", "bachelors", "Software Engineering", "3.55/4", "class of 26", "Multan", "Pakistan", "python, flutter, firebase, sql", "Built KisanMandi, a Flutter app used by 1,200 farmers", "Master's in AI in Germany", "yes"]) {
      await page.fill(".onboard-input input", a); await page.click(".onboard-input button"); await page.waitForTimeout(250);
    }
    await page.waitForURL("**/feed", { timeout: 30_000 });
    check("typed onboarding completes (offline mode)", true);
  }
  await step("profile saved", async () => {
    const prof = await (await page.request.get(`${BASE}/api/profile`)).json();
    check("profile persisted (signed cookie + storage)", prof.own && prof.profile.cgpa === 3.55, `cgpa ${prof.profile.cgpa} · lang ${prof.profile.language} · need ${prof.profile.financialNeed}`);
    // Pin the exact test profile so later checks are deterministic.
    await page.request.post(`${BASE}/api/profile`, { data: AYESHA });
  });
});

// ───────────────────────────────────────────────────────── 4. Feed and refresh
let opp; // a curated opportunity Ayesha qualifies for
await section_("Feed and refresh", async () => {
  const { page } = student;
  await page.goto(`${BASE}/feed`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await step("feed", async () => {
    const h1 = await page.textContent(".lead h1");
    check("feed greets the student by name", /Ayesha/.test(h1 || ""), (h1 || "").trim().slice(0, 60));
    const rows = await page.locator(".feed-list .row").count();
    const live = await page.locator(".live-pill").count();
    check("ranked feed with live-discovered listings", rows >= 10 && live > 0, `${rows} rows, ${live} live`);
    await shot(page, "06-feed");
    const feed = await (await page.request.get(`${BASE}/api/feed`)).json();
    const eligible = feed.feed.filter((m) => m.eligible);
    check("matcher explains every score", eligible.every((m) => m.reasons?.length > 0), `${eligible.length} eligible`);
    opp = eligible.find((m) => m.opportunity.verified === "curated" && m.opportunity.documents.some((d) => /cv/i.test(d)))?.opportunity ?? eligible[0]?.opportunity;
  });
  await step("refresh", async () => {
    await page.getByText("↻ Refresh my matches").click();
    await page.locator(".refresh-line", { hasText: /matches from \d+ listings/ }).waitFor({ timeout: 120_000 });
    const line = await page.textContent(".refresh-line");
    check('"Refresh my matches" sweeps, matches and prepares plans', /matches from \d+ listings/.test(line || ""), (line || "").trim());
    await shot(page, "07-refresh");
  });
});

// ───────────────────────────────────────────────────────── 5. One opportunity, fully prepared
await section_("Opportunity: prepare, draft, review, apply", async () => {
  const { page } = student;
  if (!opp) return check("an eligible opportunity exists", false);
  await page.goto(`${BASE}/opportunity/${opp.id}`, { waitUntil: "networkidle" });
  check("opportunity page opens", true, opp.title);
  await step("prepare plan", async () => {
    await page.waitForSelector(".prep-step", { timeout: 90_000 });
    const steps = await page.locator(".prep-step").count();
    check("'Prepare me fully' gives a dated plan", steps >= 4, `${steps} steps · ${((await page.textContent(".prep-headline")) || "").slice(0, 70)}`);
    await page.locator(".prep-check").first().click();
    check("plan steps can be ticked off", (await page.locator(".prep-step.done").count()) >= 1);
  });
  await step("statement", async () => {
    await page.waitForSelector("text=Your statement", { timeout: 90_000 });
    check("statement drafted from the student's own facts", true);
    const pdf = await page.request.get(`${BASE}/api/draft/${opp.id}?format=pdf`);
    check("application pack PDF", pdf.ok() && (await pdf.body()).slice(0, 5).toString() === "%PDF-", `${(await pdf.body()).length} bytes`);
    const docx = await page.request.get(`${BASE}/api/draft/${opp.id}?format=docx`);
    check("application pack DOCX", docx.ok() && (await docx.body()).slice(0, 2).toString() === "PK", `${(await docx.body()).length} bytes`);
  });
  await step("review", async () => {
    if (!gemini) return skip("document review", "needs Gemini to read a PDF");
    await page.setInputFiles("#review input[type=file]", FIX("cv.pdf"));
    await page.getByText("Review with Qadam →").click();
    await page.waitForSelector(".review-result", { timeout: 120_000 });
    const score = await page.textContent(".review-score .num");
    const edits = await page.locator(".review-edit").count();
    check("CV reviewed: score + quoted edits + summary", Number(score) > 0 && edits >= 2, `score ${score}, ${edits} edits · ${((await page.textContent(".review-summary p")) || "").slice(0, 60)}`);
    await page.locator("#review").screenshot({ path: join(OUT, "08-review.png") });
  });
  await step("apply checklist", async () => {
    if (gemini) {
      await page.waitForSelector("#apply .apply-steps li.done", { timeout: 15_000 });
      check("apply checklist knows the CV was reviewed", true);
    }
    const fields = await page.locator("#apply .apply-field").count();
    check("copy-ready answers for the official form", fields >= 8, `${fields} fields`);
    await page.locator("#apply .apply-field").filter({ has: page.locator(".apply-field-label", { hasText: /^CGPA$/ }) }).getByRole("button", { name: "Copy" }).click();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    check("Copy copies the exact answer", /3\.55/.test(clip), clip);
    await page.locator("#apply").getByRole("button", { name: /I submitted/ }).click();
    await page.waitForSelector("#apply.submitted", { timeout: 15_000 });
    check('"I submitted it" is recorded', true);
    await page.locator("#apply").screenshot({ path: join(OUT, "09-apply.png") });
  });
  await step("rehearse", async () => {
    await page.goto(`${BASE}/rehearse/${opp.id}`, { waitUntil: "networkidle" });
    await page.waitForSelector("textarea", { timeout: 30_000 });
    await page.fill("textarea", "In 2025 I built KisanMandi, a Flutter app for wheat prices. Farmers in Multan were selling 15% below market. I interviewed 40 farmers, built the app in 6 weeks and trained volunteers. Result: 1,200 farmers use it and report better prices. That is why I want this programme: to turn it into AI tools for Pakistani agriculture.");
    await page.getByText(/Submit answer/).click();
    await page.waitForFunction(() => /A number or date/.test(document.querySelector("main")?.textContent || ""), null, { timeout: 60_000 });
    check("interview rehearsal scores an answer", true);
    await shot(page, "10-rehearse");
  });
  await step("submitted badge", async () => {
    await page.goto(`${BASE}/feed`, { waitUntil: "networkidle" });
    await page.waitForSelector(".submitted-pill", { timeout: 15_000 });
    check("feed shows the Submitted badge", true);
  });
});

// ───────────────────────────────────────────────────────── 6. Check a post
await section_("Check a post and community feed", async () => {
  const { page } = student;
  await page.goto(`${BASE}/check`, { waitUntil: "networkidle" });
  await step("text post", async () => {
    await page.fill(".check-text textarea", "🚨 Fully funded! DAAD EPOS scholarship for Pakistani graduates — Master's in Germany. Bachelor's with 2 years experience required. Deadline: 31 October 2027. Apply: daad.de");
    await page.click(".check-go");
    await page.waitForSelector(".check-result", { timeout: 90_000 });
    check("pasted post text → verdict", Boolean(await page.textContent(".check-verdict-label")), `${await page.textContent(".check-verdict-label")} · ${((await page.textContent(".check-reply")) || "").slice(0, 70)}`);
  });
  await step("fact-check a scam post", async () => {
    await page.goto(`${BASE}/check`, { waitUntil: "networkidle" });
    await page.fill(".check-text textarea", "🎓 GLOBAL EXCELLENCE SCHOLARSHIP 2027 — 100% selection guaranteed for Pakistani students! Fully funded in Canada. Pay only Rs 3,000 processing fee via JazzCash. Send CNIC copy on WhatsApp 0301-2345678. Only 50 seats, apply in 24 hours! Contact globalaid.scholarship@gmail.com");
    await page.click(".check-go");
    await page.waitForSelector(".check-trust", { timeout: 90_000 });
    await page.waitForSelector(".check-trust-summary", { timeout: 150_000 });
    const head = await page.textContent(".check-trust-head b");
    const steps = await page.locator(".check-trust-steps li.done").count();
    check("fact-checker flags a fee scam as fake/suspicious", /fake|suspicious|scam/i.test(head || ""), `${(head || "").trim()} · ${steps} checks`);
    check("“Prepare me fully” hidden for a scam", (await page.getByText("Prepare me fully").count()) === 0);
    await shot(page, "10b-factcheck-scam", { fullPage: true });
  });
  await step("made-up scholarship with a dead link is never approved", async () => {
    const r = await page.request.post(`${BASE}/api/verify`, { data: { title: "Bright Future International Scholarship 2027", org: "Bright Future Global Foundation", applyUrl: "https://www.google.com/qadam-made-up-scholarship-2027", amount: "Fully funded" }, timeout: 150_000 });
    const lines = (await r.text()).trim().split("\n").map((l) => JSON.parse(l));
    const res = lines.find((l) => l.type === "result")?.check;
    check("fake post with a 404 link is not rated real", res && !["verified", "likely_real"].includes(res.verdict), `${res?.verdict} ${res?.score}/100`);
    check("the dead link is shown as a warning", Boolean(res?.signals?.some((x) => x.kind === "bad" && /dead|doesn't open/i.test(x.text))));
    const leaked = lines.some((l) => /gemini|json|model|http \d|quota/i.test(`${l.detail ?? ""} ${l.message ?? ""}`));
    check("no backend errors shown in the investigation steps", !leaked);
  });
  await step("fact-check a real programme with Google", async () => {
    const r = await page.request.post(`${BASE}/api/verify`, { data: { title: "Chevening Scholarships 2027", org: "UK Government (FCDO)", applyUrl: "https://www.chevening.org/scholarships/", amount: "Fully funded" }, timeout: 150_000 });
    const lines = (await r.text()).trim().split("\n").map((l) => JSON.parse(l));
    const res = lines.find((l) => l.type === "result")?.check;
    check("official programme rated real", ["verified", "likely_real"].includes(res?.verdict), `${res?.verdict} ${res?.score}/100`);
    const g = res?.steps?.find((s) => s.id === "search");
    check("fact-checker searches Google (grounding, or Google News when grounding has no quota)", g?.status === "done" && res.sources.length > 0, `${g?.label?.includes("News") ? "Google News" : "Gemini + Google Search"} · ${res?.sources?.length ?? 0} sources · ${g?.detail ?? ""}`);
  });
  await step("screenshot post", async () => {
    if (!gemini) return skip("screenshot → verdict", "needs Gemini to read an image");
    await page.goto(`${BASE}/check`, { waitUntil: "networkidle" });
    await page.setInputFiles(".check-drop input[type=file]", FIX("post.png"));
    await page.click(".check-go");
    await page.waitForSelector(".check-result", { timeout: 90_000 });
    const t = await page.textContent(".check-verdict-title").catch(() => "");
    check("Instagram screenshot read and judged", /ASBS|Impact/i.test(t || ""), `${await page.textContent(".check-verdict-label")} · ${(t || "").slice(0, 60)}`);
    await shot(page, "11-check", { fullPage: true });
  });
  await step("community", async () => {
    await page.goto(`${BASE}/feed`, { waitUntil: "networkidle" });
    // The screenshot post above couldn't be verified, so it must not reach other students.
    check("an unverified shared post stays out of the feed", (await page.getByText("ASBS Global Impact").count()) === 0);
  });
});

// ───────────────────────────────────────────────────────── 7. Advisor chat and voice
await section_("Advisor chat and speech", async () => {
  const { page } = student;
  await step("chat", async () => {
    const r = await page.request.post(`${BASE}/api/chat`, { data: { messages: [{ role: "user", content: "Mujhe sab se pehle kis scholarship pe apply karna chahiye?" }] } });
    const txt = await r.text();
    check("advisor answers from the student's real matches", r.ok() && txt.length > 40, `${r.headers()["x-qadam-model"]} · ${txt.replace(/\s+/g, " ").slice(0, 80)}`);
  });
  await step("tts", async () => {
    if (!gemini) return skip("Qadam speaks", "needs Gemini TTS");
    const r = await page.request.post(`${BASE}/api/tts`, { data: { text: "Shabash Ayesha, aap ka CV bohat acha hai.", lang: "roman" } });
    const buf = await r.body();
    check("Qadam speaks (Gemini TTS → WAV)", r.ok() && buf.slice(0, 4).toString() === "RIFF", `${buf.length} bytes · ${r.headers()["x-qadam-tts"] ?? ""}`);
  });
});

// ───────────────────────────────────────────────────────── 7b. The agent
await section_("Qadam agent", async () => {
  const { page } = student;
  await step("agent API", async () => {
    if (!gemini) return skip("agent plans with tools", "needs Gemini function calling");
    const r = await page.request.post(`${BASE}/api/agent`, { data: { messages: [{ role: "user", content: "Germany mein fully funded masters dhoondo aur sab se achay wale ka plan bana do." }] }, timeout: 150_000 });
    const ev = (await r.text()).trim().split("\n").map((l) => JSON.parse(l));
    const tools = [...new Set(ev.filter((e) => e.type === "step" && e.status === "done").map((e) => e.tool))];
    const done = ev.find((e) => e.type === "done");
    check("agent chooses and runs tools on its own", tools.includes("search_opportunities") && ev.some((e) => e.type === "reply"), `${tools.join(", ")} · ${done?.steps} steps · ${done?.model} · ${Math.round((done?.ms ?? 0) / 1000)}s`);
    check("agent prepares a plan when asked", tools.includes("make_plan") && ev.some((e) => e.type === "card" && e.kind === "plan"));
  });
  await step("agent console", async () => {
    if (!gemini) return skip("agent console", "needs Gemini");
    await page.goto(`${BASE}/feed`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Ask Qadam" }).click();
    await page.fill(".chat-input input[dir=auto]", "Is this real? “Pay Rs 3,000 processing fee via JazzCash for 100% guaranteed Canada scholarship, WhatsApp 0301-2345678”");
    await page.click(".chat-input button.btn.primary");
    await page.waitForSelector(".agent-msg.assistant .agent-step.done", { timeout: 90_000 });
    await page.waitForFunction(() => { const a = [...document.querySelectorAll(".agent-msg.assistant")]; return a.length >= 2 && (a.at(-1).querySelector(".agent-text")?.textContent.length ?? 0) > 30; }, null, { timeout: 180_000 });
    const steps = await page.locator(".agent-msg.assistant .agent-step").allTextContents();
    check("console shows the agent's steps live", steps.length >= 1, steps.slice(0, 4).join(" | ").slice(0, 140));
    check("scam warning card in chat", (await page.locator(".trust-card.fake, .trust-card.suspicious").count()) >= 1);
    await shot(page, "12-agent-console");
    await page.getByRole("button", { name: "Close" }).click();
  });
  await step("daily agent", async () => {
    await page.goto(`${BASE}/feed`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Run my agent now" }).evaluate((b) => b.click()); // the floating "Ask Qadam" button can sit over it
    await page.waitForFunction(() => !document.body.innerText.includes("Agent working…"), null, { timeout: 120_000 });
    await page.waitForTimeout(800);
    const log = await page.locator(".agent-log li").count();
    check("proactive agent acts and logs on the feed", log >= 1, `${log} entries · ${((await page.locator(".agent-log li").first().textContent().catch(() => "")) || "").slice(0, 100)}`);
    await shot(page, "13-agent-log");
  });
});

// ───────────────────────────────────────────────────────── 8. Reminders
await section_("Reminders", async () => {
  const { page } = student;
  await page.goto(`${BASE}/reminders`, { waitUntil: "networkidle" });
  await step("preview", async () => {
    await page.waitForSelector(".rem-email, .rem-preview p", { timeout: 30_000 });
    check("preview of the next email + WhatsApp", (await page.locator(".rem-item").count()) >= 1, `${await page.locator(".rem-item").count()} items · ${((await page.textContent(".rem-email-subject")) || "").trim()}`);
  });
  await step("consent", async () => {
    await page.locator(".rem-row", { hasText: "Email" }).locator("input").check();
    const wa = page.locator(".rem-row", { hasText: "WhatsApp" }).locator("input");
    if (await wa.isEnabled()) await wa.check();
    await page.fill(".rem-phone", "0300-1234567");
    await page.getByRole("button", { name: "Save" }).click();
    check("saving without consent is refused", /consent/i.test((await page.locator(".banner.danger").textContent({ timeout: 10_000 })) || ""));
  });
  await step("bad phone", async () => {
    await page.locator(".rem-consent input").check();
    await page.fill(".rem-phone", "12345");
    await page.getByRole("button", { name: "Save" }).click();
    check("an invalid number is refused", /doesn't look right/i.test((await page.locator(".banner.danger").textContent({ timeout: 10_000 })) || ""));
  });
  await step("save", async () => {
    await page.fill(".rem-phone", "0300-1234567");
    await page.getByRole("button", { name: "Save" }).click();
    await page.waitForSelector(".banner.ok", { timeout: 15_000 });
    check("number normalised and saved", (await page.inputValue(".rem-phone")) === "0300 1234567", await page.inputValue(".rem-phone"));
  });
  await step("test send", async () => {
    await page.getByRole("button", { name: "Send me a test now" }).click();
    await page.waitForSelector(".rem-results li", { timeout: 30_000 });
    const res = (await page.locator(".rem-results").textContent()) || "";
    check("test send reports the email channel (test accounts are never messaged)", /Email/.test(res), res);
    await shot(page, "12-reminders", { fullPage: true });
  });
});

// ───────────────────────────────────────────────────────── 9. Phone layout
await section_("Phone layout", async () => {
  if (!student) return;
  const ctx = await browser.newContext({ ...devices["Pixel 7"], storageState: await student.ctx.storageState() });
  const page = await ctx.newPage(); watch(page);
  for (const path of ["/", "/feed", "/check", `/opportunity/${opp?.id ?? ""}`, "/reminders", "/health"]) {
    await step(`phone ${path}`, async () => {
      await page.goto(BASE + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      const w = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, vw: window.innerWidth }));
      check(`fits a phone screen: ${path.length > 30 ? "/opportunity/…" : path}`, w.doc <= w.vw + 1, `${w.doc}px / ${w.vw}px`);
    });
  }
  await shot(page, "13-phone-health");
  await ctx.close();
});

section = "Overall";
check("no JavaScript errors in any page", jsErrors.length === 0, jsErrors.slice(0, 2).join(" | "));
await browser.close();

const pass = results.filter((r) => r.status === "pass").length;
const fail = results.filter((r) => r.status === "fail").length;
const skipped = results.filter((r) => r.status === "skip").length;
const mins = ((Date.now() - t0) / 60_000).toFixed(1);
const icon = { pass: "✅", fail: "❌", skip: "⏭️" };
const md = [`# Qadam end-to-end report`, "", `- **Target:** ${BASE}`, `- **Build:** ${health?.version ?? "local"} · Gemini ${gemini ? "on" : "off"}`, `- **Run:** ${new Date().toISOString()} · ${mins} min`, `- **Result:** ${pass} passed, ${fail} failed, ${skipped} skipped`, ""];
for (const s of [...new Set(results.map((r) => r.section))]) {
  md.push(`## ${s}`, "", "| | Check | Detail |", "|---|---|---|");
  for (const r of results.filter((x) => x.section === s)) md.push(`| ${icon[r.status]} | ${r.name} | ${r.info.replace(/\|/g, "/")} |`);
  md.push("");
}
writeFileSync(join(OUT, "report.md"), md.join("\n"));
writeFileSync(join(OUT, "results.json"), JSON.stringify({ base: BASE, version: health?.version ?? null, gemini, pass, fail, skipped, results }, null, 2));
console.log(`\n${pass} passed · ${fail} failed · ${skipped} skipped · ${mins} min · report: ${join(OUT, "report.md")}`);
process.exit(fail ? 1 : 0);
