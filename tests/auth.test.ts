import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

delete process.env.KV_REST_API_URL;
delete process.env.BREVO_API_KEY;
delete process.env.REMINDER_FROM_EMAIL;
process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-auth-"));
const { requestCode, verifyCode } = await import("../src/lib/otp.ts");
const { makeSession, validSession, endAllSessions } = await import("../src/lib/session.ts");
const { seal, unseal } = await import("../src/lib/seal.ts");

const env = process.env as Record<string, string | undefined>;
function withEnv<T>(vars: Record<string, string | undefined>, fn: () => Promise<T>): Promise<T> {
  const old = Object.fromEntries(Object.keys(vars).map((k) => [k, env[k]]));
  Object.assign(env, vars);
  for (const [k, v] of Object.entries(vars)) if (v === undefined) delete env[k];
  return fn().finally(() => {
    for (const [k, v] of Object.entries(old)) if (v === undefined) delete env[k]; else env[k] = v;
  });
}

test("a sign-in code works once, and only the right code works", async () => {
  const now = Date.UTC(2026, 11, 3, 9);
  const r = await requestCode("amina@uni.edu.pk", { now });
  assert.ok(r.ok && r.delivered === "dev", "local development shows the code instead of emailing it");
  const code = (r as { devCode: string }).devCode;
  assert.match(code, /^\d{6}$/);
  assert.deepEqual((await verifyCode("amina@uni.edu.pk", code === "000000" ? "111111" : "000000", now)).ok, false);
  assert.deepEqual(await verifyCode("amina@uni.edu.pk", code, now), { ok: true });
  assert.equal((await verifyCode("amina@uni.edu.pk", code, now)).ok, false, "a used code can't be reused");
});

test("codes expire after 10 minutes and lock after 5 wrong guesses", async () => {
  const now = Date.UTC(2026, 11, 3, 10);
  const r = (await requestCode("bilal@uni.edu.pk", { now })) as { devCode: string };
  assert.equal((await verifyCode("bilal@uni.edu.pk", r.devCode, now + 11 * 60_000)).ok, false);

  const r2 = (await requestCode("sana@uni.edu.pk", { now })) as { devCode: string };
  const wrong = r2.devCode === "999999" ? "888888" : "999999";
  for (let i = 0; i < 5; i++) await verifyCode("sana@uni.edu.pk", wrong, now);
  assert.equal((await verifyCode("sana@uni.edu.pk", r2.devCode, now)).ok, false, "the right code no longer works after 5 misses");
});

test("asking again within a minute is refused", async () => {
  const now = Date.UTC(2026, 11, 3, 11);
  await requestCode("hina@uni.edu.pk", { now });
  const again = await requestCode("hina@uni.edu.pk", { now: now + 10_000 });
  assert.equal(again.ok, false);
});

test("production never shows a code on screen, except to the e2e suite for test addresses", async () => {
  await withEnv({ NODE_ENV: "production", AUTH_SECRET: "prod-secret-for-tests", E2E_LOGIN_SECRET: "e2e-secret" }, async () => {
    const real = await requestCode("real.person@gmail.com", { now: Date.UTC(2026, 11, 3, 12) });
    assert.equal(real.ok, false, "no email service configured: email sign-in is unavailable, Google still works");
    const e2e = await requestCode("bot@example.com", { now: Date.UTC(2026, 11, 3, 12), e2eSecret: "e2e-secret" });
    assert.ok(e2e.ok && e2e.delivered === "dev");
    const forged = await requestCode("bot2@example.com", { now: Date.UTC(2026, 11, 3, 12), e2eSecret: "guess" });
    assert.equal(forged.ok, false);
  });
});

test("production refuses the development signing secret", async () => {
  await withEnv({ NODE_ENV: "production", AUTH_SECRET: undefined, NEXTAUTH_SECRET: undefined, GOOGLE_CLIENT_SECRET: undefined }, async () => {
    assert.throws(() => seal({ a: 1 }));
    assert.equal(unseal("anything.at-all"), null);
  });
});

test("old unverified sessions and ended sessions are rejected", async () => {
  const legacy = { email: "old@uni.edu.pk", name: "Old", signedUpAt: "2026-11-01T00:00:00Z", provider: "google" as const };
  assert.equal(await validSession(legacy), null, "sessions minted before verified sign-in stop working");
  const s = makeSession("now@uni.edu.pk", "Now", "email", { ep: 0 });
  assert.ok(await validSession(s));
  await endAllSessions("now@uni.edu.pk");
  assert.equal(await validSession(s), null, "signing out everywhere ends this session");
});
