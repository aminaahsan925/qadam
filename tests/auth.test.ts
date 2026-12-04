import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

delete process.env.KV_REST_API_URL;
delete process.env.BREVO_API_KEY;
delete process.env.REMINDER_FROM_EMAIL;
process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-auth-"));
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
