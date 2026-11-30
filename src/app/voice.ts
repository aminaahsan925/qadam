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

export function stopSpeaking() {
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
  const voice = VOICE_TAGS[lang].map((tag) => voices.find((v) => v.lang.toLowerCase().startsWith(tag.toLowerCase()))).find(Boolean);
  // An English voice reading Urdu script is gibberish; stay silent instead.
  if (isRtl(text) && !voice) return Promise.resolve();
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = 0.98;
    u.onend = u.onerror = () => resolve();
    synth.speak(u);
  });
}

/** Speak with Qadam's Gemini voice; fall back to the browser's voice. */
export async function speak(text: string, lang: Lang, onState?: (speaking: boolean) => void): Promise<void> {
  stopSpeaking();
  const clean = text.replace(/[*_#>`•]/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return;
  onState?.(true);
  try {
    const res = await fetch("/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: clean, lang }) });
    if (!res.ok) throw new Error("tts unavailable");
    const url = URL.createObjectURL(await res.blob());
    const audio = new Audio(url);
    current = audio;
    await new Promise<void>((resolve) => {
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
      audio.onpause = () => resolve();
      audio.play().catch(() => resolve());
    });
    URL.revokeObjectURL(url);
  } catch {
    await browserSpeak(clean, lang);
  } finally {
    onState?.(false);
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
