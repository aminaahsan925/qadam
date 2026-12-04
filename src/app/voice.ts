import { VOICE_TAGS, isRtl, type Lang } from "@/lib/language";

/** Browser-side voice helpers: record → 16 kHz WAV, speak with Qadam's voice, shrink uploads. */

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const out = new Uint8Array(44 + samples.length * 2);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return out;
}

/** Any recorded blob (webm/opus, ogg, mp4) → mono 16 kHz WAV, base64. */
export async function blobToWavBase64(blob: Blob, rate = 16_000): Promise<string> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    const frames = Math.max(1, Math.ceil(decoded.duration * rate));
    const offline = new OfflineAudioContext(1, frames, rate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start();
    const rendered = await offline.startRendering();
    return toBase64(encodeWav(rendered.getChannelData(0), rate));
  } finally {
    ctx.close().catch(() => {});
  }
}

export class Recorder {
  private rec: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private analyser: AnalyserNode | null = null;
  private ctx: AudioContext | null = null;
  private started = 0;

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.ctx = new AudioContext();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);
    this.chunks = [];
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(250);
    this.started = Date.now();
  }

  /** 0..1 loudness, for the live waveform. */
  level(): number {
    if (!this.analyser) return 0;
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteTimeDomainData(data);
    let peak = 0;
    for (const d of data) peak = Math.max(peak, Math.abs(d - 128));
    return Math.min(1, peak / 64);
  }

  async stop(): Promise<{ data: string; seconds: number }> {
    const rec = this.rec;
    if (!rec) throw new Error("Not recording");
    const done = new Promise<void>((r) => (rec.onstop = () => r()));
    rec.stop();
    await done;
    const seconds = (Date.now() - this.started) / 1000;
    const blob = new Blob(this.chunks, { type: rec.mimeType || "audio/webm" });
    this.cleanup();
    return { data: await blobToWavBase64(blob), seconds };
  }

  cancel() {
    try {
      this.rec?.stop();
    } catch {}
    this.cleanup();
  }

  private cleanup() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.ctx?.close().catch(() => {});
    this.rec = null;
    this.stream = null;
    this.analyser = null;
    this.ctx = null;
  }
}

let current: HTMLAudioElement | null = null;
let speakToken = 0;

/* ---- Talking mascot: who is speaking, and how wide the mouth should be ---- */
let speakingNow = false;
let envelope: Float32Array | null = null; // loudness per 30 ms of the current clip, 0..1
const FRAME = 0.03;

function setSpeakingNow(on: boolean) {
  if (speakingNow === on) return;
  speakingNow = on;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("qadam:voice", { detail: on }));
}

export const isSpeaking = () => speakingNow;

/** 0 (closed) .. 1 (wide open): follows the real loudness of Qadam's voice. */
export function mouthLevel(now = performance.now()): number {
  if (!speakingNow) return 0;
  if (current && !current.paused) {
    if (!envelope) return 0.35 + 0.35 * Math.abs(Math.sin(now / 95));
    return envelope[Math.min(envelope.length - 1, Math.floor(current.currentTime / FRAME))] ?? 0;
  }
  // Browser voice gives no audio data: a natural-looking syllable rhythm instead.
  if (typeof window !== "undefined" && window.speechSynthesis?.speaking) return Math.max(0, Math.sin(now / 85) * 0.6 + Math.sin(now / 37) * 0.3);
  return 0;
}

async function loudness(blob: Blob): Promise<Float32Array | null> {
  try {
    const Ctx = window.OfflineAudioContext;
    if (!Ctx) return null;
    const buf = await new Ctx(1, 1, 22_050).decodeAudioData(await blob.arrayBuffer());
    const data = buf.getChannelData(0);
    const step = Math.max(1, Math.round(buf.sampleRate * FRAME));
    const env = new Float32Array(Math.ceil(data.length / step));
    let peak = 1e-4;
    for (let f = 0; f < env.length; f++) {
      let sum = 0;
      const end = Math.min(data.length, (f + 1) * step);
      for (let i = f * step; i < end; i++) sum += data[i] * data[i];
      env[f] = Math.sqrt(sum / step);
      if (env[f] > peak) peak = env[f];
    }
    for (let f = 0; f < env.length; f++) env[f] = Math.min(1, Math.pow(env[f] / (peak * 0.7), 0.8));
    return env;
  } catch {
    return null;
  }
}

export function stopSpeaking() {
  speakToken += 1;
  setSpeakingNow(false);
  if (current) {
    current.pause();
    current = null;
  }
  if (typeof window !== "undefined") window.speechSynthesis?.cancel();
}

function browserSpeak(text: string, lang: Lang): Promise<void> {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return Promise.resolve();
  const voices = synth.getVoices();
  // Qadam has one voice: a young woman's. Prefer a female system voice in the right language.
  const FEMALE = /female|woman|zira|samantha|karen|moira|tessa|veena|heera|kalpana|aria|jenny|neerja|swara|uzma|lekha|google uk english female|victoria|fiona|serena|susan|hazel/i;
  const voice = VOICE_TAGS[lang]
    .map((tag) => {
      const inLang = voices.filter((v) => v.lang.toLowerCase().startsWith(tag.toLowerCase()));
      return inLang.find((v) => FEMALE.test(v.name)) ?? inLang[0];
    })
    .find(Boolean);
  // An English voice reading Urdu script is gibberish; stay silent instead.
  if (isRtl(text) && !voice) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    // Upbeat, puppet-like delivery for the fallback voice too.
    u.rate = 1.08;
    u.pitch = 1.15;
    // Some browsers never fire onend; don't let that freeze the conversation.
    const guard = setTimeout(resolve, 1500 + text.length * 90);
    u.onend = u.onerror = () => {
      clearTimeout(guard);
      resolve();
    };
    synth.speak(u);
  });
}

const clean = (text: string) => text.replace(/[*_#>`•]/g, " ").replace(/\s+/g, " ").trim();

/** Split into sentence-sized pieces so the first one can play while the rest are generated. */
export function speechChunks(text: string): string[] {
  const sentences = clean(text).match(/[^.!?۔؟]+[.!?۔؟]*\s*/g) ?? [clean(text)];
  const out: string[] = [];
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    // Keep tiny fragments ("Shabash!") with the next sentence; split runaway sentences at commas.
    if (out.length && out[out.length - 1].length < 25) out[out.length - 1] += ` ${s}`;
    else if (s.length > 220) out.push(...(s.match(/[^,،]+[,،]?\s*/g) ?? [s]).map((x) => x.trim()).filter(Boolean));
    else out.push(s);
  }
  return out;
}

// Clips already requested (greetings are prefetched), keyed by exact text.
const clips = new Map<string, Promise<Blob | null>>();

function fetchClip(text: string, lang: Lang): Promise<Blob | null> {
  const hit = clips.get(text);
  if (hit) return hit;
  const p = fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang }) })
    .then(async (res) => (res.ok ? await res.blob() : null))
    .catch(() => null);
  clips.set(text, p);
  p.then((b) => {
    if (!b) clips.delete(text);
  });
  if (clips.size > 60) clips.delete(clips.keys().next().value!);
  return p;
}

/** Start generating a line's voice now so it plays instantly later. */
export function prefetchSpeech(text: string, lang: Lang) {
  for (const c of speechChunks(text)) void fetchClip(c, lang);
}

function play(blob: Blob, token: number): Promise<void> {
  if (token !== speakToken) return Promise.resolve();
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  current = audio;
  envelope = null;
  void loudness(blob).then((env) => {
    if (current === audio) envelope = env;
  });
  return new Promise<void>((resolve) => {
    const done = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
    audio.onended = done;
    audio.onerror = done;
    audio.onpause = done;
    audio.play().catch(done);
  });
}

/**
 * Speak with Qadam's Gemini voice, sentence by sentence: every sentence is
 * generated in parallel and played in order, so speech starts as soon as the
 * first one is ready. Falls back to the browser's voice for whatever is left.
 */
export async function speak(text: string, lang: Lang, onState?: (speaking: boolean) => void): Promise<void> {
  stopSpeaking();
  const token = speakToken;
  const parts = speechChunks(text);
  if (!parts.length) {
    onState?.(false);
    return;
  }
  onState?.(true);
  setSpeakingNow(true);
  // A voice clip that never arrives must not leave anything stuck on "speaking".
  const withTimeout = (p: Promise<Blob | null>) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), 12_000))]);
  try {
    const pending = parts.map((p) => withTimeout(fetchClip(p, lang)));
    for (let i = 0; i < parts.length; i++) {
      // One voice all the way: a sentence that failed gets one more try before the browser voice steps in.
      const blob = (await pending[i]) ?? (await withTimeout(fetchClip(parts[i], lang)));
      if (token !== speakToken) return;
      if (!blob) {
        await browserSpeak(parts.slice(i).join(" "), lang);
        return;
      }
      await play(blob, token);
      if (token !== speakToken) return;
    }
  } finally {
    // Always clear this caller's state, even when a newer speech or "voice off" cancelled it.
    onState?.(false);
    if (token === speakToken) setSpeakingNow(false);
  }
}

/** PDFs pass through; photos are resized to ≤1600 px JPEG so uploads stay small. */
export async function fileToPart(file: File): Promise<{ mimeType: string; data: string }> {
  if (file.type.startsWith("image/") && !/heic|heif/i.test(file.type)) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { mimeType: "image/jpeg", data: dataUrl.split(",")[1] };
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  return { mimeType: file.type || "application/pdf", data: toBase64(buf) };
}
