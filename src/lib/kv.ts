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

/*
 * Atomic structures. On Upstash each call is one Redis command, so concurrent
 * serverless instances can't lose each other's writes the way a read-modify-write
 * of one JSON value can. Locally (one process) they are emulated on a JSON file,
 * serialised through a per-key promise chain.
 */

const locks = new Map<string, Promise<unknown>>();
async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(key, next.catch(() => undefined));
  return next;
}

async function readLocal<T>(key: string, empty: T): Promise<T> {
  mem.delete(key);
  return (await kvGet<T>(key)) ?? empty;
}

/** Increments a counter and returns its new value. The TTL is set when the counter is created. */
export async function kvIncr(key: string, ttlSeconds: number): Promise<number> {
  if (storageBackend() === "upstash") {
    const n = Number(await upstash(["INCR", key]));
    if (n === 1) await upstash(["EXPIRE", key, ttlSeconds]);
    return n;
  }
  return withLock(key, async () => {
    const now = Date.now();
    const cur = await readLocal<{ n: number; exp: number }>(key, { n: 0, exp: 0 });
    const next = cur.exp > now ? { n: cur.n + 1, exp: cur.exp } : { n: 1, exp: now + ttlSeconds * 1000 };
    await kvSet(key, next);
    return next.n;
  });
}

export async function kvSAdd(key: string, member: string): Promise<void> {
  if (storageBackend() === "upstash") {
    await upstash(["SADD", key, member]);
    return;
  }
  await withLock(key, async () => {
    const set = await readLocal<string[]>(key, []);
    if (!set.includes(member)) await kvSet(key, [...set, member]);
  });
}

export async function kvSRem(key: string, member: string): Promise<void> {
  if (storageBackend() === "upstash") {
    await upstash(["SREM", key, member]);
    return;
  }
  await withLock(key, async () => {
    const set = await readLocal<string[]>(key, []);
    if (set.includes(member)) await kvSet(key, set.filter((m) => m !== member));
  });
}

export async function kvSMembers(key: string): Promise<string[]> {
  if (storageBackend() === "upstash") {
    const r = await upstash(["SMEMBERS", key]);
    return Array.isArray(r) ? r.map(String) : [];
  }
  return readLocal<string[]>(key, []);
}

/** One field of a hash: a JSON value per id, written independently of the other fields. */
export async function kvHSet(key: string, field: string, value: unknown): Promise<void> {
  const raw = JSON.stringify(value);
  if (storageBackend() === "upstash") {
    await upstash(["HSET", key, field, raw]);
    return;
  }
  await withLock(key, async () => {
    const h = await readLocal<Record<string, string>>(key, {});
    await kvSet(key, { ...h, [field]: raw });
  });
}

export async function kvHGet<T>(key: string, field: string): Promise<T | null> {
  let raw: unknown;
  if (storageBackend() === "upstash") raw = await upstash(["HGET", key, field]);
  else raw = (await readLocal<Record<string, string>>(key, {}))[field];
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function kvHGetAll<T>(key: string): Promise<Record<string, T>> {
  let flat: Record<string, string> = {};
  if (storageBackend() === "upstash") {
    const r = await upstash(["HGETALL", key]);
    if (Array.isArray(r)) for (let i = 0; i + 1 < r.length; i += 2) flat[String(r.at(i))] = String(r.at(i + 1));
    else if (r && typeof r === "object") flat = r as Record<string, string>;
  } else {
    flat = await readLocal<Record<string, string>>(key, {});
  }
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(flat)) {
    try {
      out[k] = JSON.parse(v) as T;
    } catch {}
  }
  return out;
}

export async function kvHDel(key: string, field: string): Promise<void> {
  if (storageBackend() === "upstash") {
    await upstash(["HDEL", key, field]);
    return;
  }
  await withLock(key, async () => {
    const h = await readLocal<Record<string, string>>(key, {});
    if (field in h) {
      delete h[field];
      await kvSet(key, h);
    }
  });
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
