import { promises as fs } from "fs";
import path from "path";

/**
 * Qadam's storage layer. One small key/value API, three backends:
 *
 *   upstash  Vercel KV / Upstash Redis over REST, when KV_REST_API_URL +
 *            KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_*) are set. Shared by
 *            every serverless instance and survives deploys.
 *   tmp      /tmp/qadam on Vercel without KV. Writable, survives within a
 *            warm instance; cold starts fall back to the committed seed.
 *   fs       ./data locally.
 *
 * Every backend is fronted by an in-process cache and backed by the files
 * committed under ./data, so a read never fails just because storage is
 * empty or unreachable.
 */

export type StorageBackend = "upstash" | "tmp" | "fs";

type MemEntry = { value: string; at: number };
const g = globalThis as typeof globalThis & { __qadamKv?: Map<string, MemEntry> };
const mem: Map<string, MemEntry> = (g.__qadamKv ??= new Map());

/** Remote storage can be written by another instance, so cache it briefly. */
const REMOTE_CACHE_MS = 15_000;

function upstashConfig(): { url: string; token: string } | null {
  const url = (process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL)?.trim();
  const token = (process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN)?.trim();
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export function storageBackend(): StorageBackend {
  if (upstashConfig()) return "upstash";
  return process.env.VERCEL ? "tmp" : "fs";
}

function fileFor(key: string, dir: string) {
  return path.join(dir, `${key.replace(/[^a-z0-9._-]+/gi, "_")}.json`);
}
const SEED_DIR = path.join(process.cwd(), "data");
/** Only committed snapshots seed the store; runtime files in ./data never leak into other instances or tests. */
const SEED_KEYS = new Set(["discovered"]);
const writeDir = () => process.env.QADAM_DATA_DIR ?? (process.env.VERCEL ? "/tmp/qadam" : SEED_DIR);

async function upstash(cmd: (string | number)[]): Promise<unknown> {
  const cfg = upstashConfig()!;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(cfg.url, {
      method: "POST",
      headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
      body: JSON.stringify(cmd),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`KV HTTP ${res.status}`);
    return ((await res.json()) as { result?: unknown }).result ?? null;
  } finally {
    clearTimeout(t);
  }
}

async function readRaw(key: string, fresh = false): Promise<string | null> {
  const backend = storageBackend();
  const cached = mem.get(key);
  if (cached && (backend !== "upstash" || (!fresh && Date.now() - cached.at < REMOTE_CACHE_MS))) return cached.value;

  let value: string | null = null;
  try {
    if (backend === "upstash") {
      const r = await upstash(["GET", key]);
      value = typeof r === "string" ? r : null;
    } else {
      value = await fs.readFile(fileFor(key, writeDir()), "utf8");
    }
  } catch {
    value = null;
  }
  if (value === null && backend === "upstash" && cached) return cached.value;
  if (value === null && SEED_KEYS.has(key) && writeDir() !== SEED_DIR) {
    try {
      value = await fs.readFile(fileFor(key, SEED_DIR), "utf8");
    } catch {
      value = null;
    }
  }
  if (value !== null) mem.set(key, { value, at: Date.now() });
  return value;
}

/**
 * `fresh` skips the short remote cache. Use it for anything that is read and
 * then written back (a student's queue, contact or the shared lists): another
 * instance may have changed it seconds ago, and a stale copy would undo that.
 */
export async function kvGet<T>(key: string, opts: { fresh?: boolean } = {}): Promise<T | null> {
  const raw = await readRaw(key, opts.fresh);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Writes through the cache. Returns false when durable storage refused the write. */
export async function kvSet(key: string, value: unknown, ttlSeconds?: number): Promise<boolean> {
  const raw = JSON.stringify(value);
  mem.set(key, { value: raw, at: Date.now() });
  try {
    if (storageBackend() === "upstash") {
      await upstash(ttlSeconds ? ["SET", key, raw, "EX", ttlSeconds] : ["SET", key, raw]);
    } else {
      const dir = writeDir();
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(fileFor(key, dir), raw);
    }
    return true;
  } catch {
    return false;
  }
}

export async function kvDel(key: string): Promise<void> {
  mem.delete(key);
  try {
    if (storageBackend() === "upstash") await upstash(["DEL", key]);
    else await fs.rm(fileFor(key, writeDir()), { force: true });
  } catch {}
}

/** Round-trips a probe value so the health page can say whether writes really persist. */
export async function kvProbe(): Promise<{ backend: StorageBackend; ok: boolean; error?: string }> {
  const backend = storageBackend();
  const key = "health_probe";
  const stamp = new Date().toISOString();
  try {
    mem.delete(key);
    const wrote = await kvSet(key, { stamp }, 60);
    mem.delete(key);
    const back = await kvGet<{ stamp: string }>(key);
    return { backend, ok: wrote && back?.stamp === stamp };
  } catch (e) {
    return { backend, ok: false, error: (e as Error).message };
  }
}
