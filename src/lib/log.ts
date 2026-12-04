/**
 * One-line JSON logs, readable in Vercel's log view and easy to filter by `event`.
 * Never pass an email address, phone number or document text: identify a student by
 * `who(email)` (a short one-way hash) if you need to correlate lines.
 */
import { createHash } from "node:crypto";

type Fields = Record<string, string | number | boolean | null | undefined>;

function emit(level: "info" | "warn" | "error", event: string, fields: Fields) {
  const line = JSON.stringify({ level, event, at: new Date().toISOString(), ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields: Fields = {}) => emit("info", event, fields),
  warn: (event: string, fields: Fields = {}) => emit("warn", event, fields),
  error: (event: string, err: unknown, fields: Fields = {}) => {
    const e = err as { name?: string; message?: string; status?: number; code?: string };
    emit("error", event, { ...fields, error: e?.name ?? "Error", message: String(e?.message ?? err).slice(0, 300), status: e?.status, code: e?.code });
  },
};

export const who = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex").slice(0, 10);
