"use client";

import { motion, AnimatePresence } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const GOOGLE_ERRORS: Record<string, string> = {
  google_unconfigured: "Google sign-in isn't set up yet on the server. Use email for now.",
  google_denied: "Google sign-in was cancelled.",
  google_state: "Google sign-in expired — please try again.",
  google_no_code: "Google sign-in didn't complete — please try again.",
  google_token: "Couldn't verify your Google account. Please try again.",
  google_userinfo: "Couldn't read your Google profile. Please try again.",
  google_exchange: "Google sign-in failed. Please try again.",
  consent_required: "Please tick the box to accept the privacy policy and terms first.",
};

export default function SignInForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"choose" | "email" | "code">("choose");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) {
      setError(GOOGLE_ERRORS[code] ?? "Sign-in failed. Please try again.");
      window.history.replaceState({}, "", "/sign-in");
    }
  }, []);

  function continueWithGoogle() {
    if (!consent) {
      setError(GOOGLE_ERRORS.consent_required);
      return;
    }
    setBusy(true);
    window.location.href = "/api/auth/google?consent=1";
  }

  async function call(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) setError(body.error ?? "Could not sign in");
    return res.ok ? body : null;
  }

  async function requestCode() {
    if (!consent) {
      setError(GOOGLE_ERRORS.consent_required);
      return;
    }
    const body = await call({ action: "request", email });
    if (!body) return;
    setDevCode(body.devCode ?? null);
    setCode("");
    setMode("code");
  }

  async function verify() {
    const body = await call({ action: "verify", email, name, code, consent });
    if (body) router.push("/onboarding");
  }

  const consentBox = (
    <label className="consent-check">
      <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
      <span>
        I accept the <a href="/privacy" target="_blank">privacy policy</a> and <a href="/terms" target="_blank">terms</a>, and I am
        18 or older, or my parent or guardian agrees to me using Qadam.
      </span>
    </label>
  );

  return (
    <main className="signin-page">
      <div className="signin-bg" aria-hidden>
        <svg viewBox="0 0 1200 800" preserveAspectRatio="none">
          {Array.from({ length: 14 }).map((_, i) => (
            <motion.path
              key={i}
              d={`M${80 + i * 80},${720 - i * 10} q30,-40 60,0 t60,0 t60,0 t60,0 t60,0`}
              fill="none"
              stroke="rgba(11,74,51,0.06)"
              strokeWidth="1"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 2.5, delay: i * 0.1, ease: "easeInOut" }}
            />
          ))}
        </svg>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="signin-card"
      >
        <div className="signin-brand">
          <motion.span
            className="brand-mark"
            initial={{ scale: 0.6, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="ur">قدم</span>
          </motion.span>
          <div>
            <div className="brand-name">Qadam</div>
            <div className="brand-tag">Your first step, every day</div>
          </div>
        </div>

        <h1 className="display">
          The agent that <em>applies</em> for you.
        </h1>
        <p className="lead-copy">
          Sign in to let Qadam sweep live opportunity feeds every day, match them to your profile,
          and have a complete, ready-to-submit application pack waiting when you wake up.
        </p>

        <AnimatePresence mode="wait" initial={false}>
          {mode === "choose" ? (
            <motion.div
              key="choose"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="signin-actions"
            >
              <button
                className="btn google"
                disabled={busy}
                onClick={continueWithGoogle}
              >
                <GoogleIcon /> {busy ? "Redirecting to Google…" : "Continue with Google"}
              </button>
              <button className="btn" disabled={busy} onClick={() => setMode("email")}>
                Continue with email
              </button>
              {consentBox}
              {error && <div className="banner danger">{error}</div>}
              <p className="signin-foot">
                Email sign-in sends a one-time code to your inbox. Google sign-in uses your real Google account.
              </p>
            </motion.div>
          ) : mode === "email" ? (
            <motion.form
              key="email"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="signin-actions"
              onSubmit={(e) => {
                e.preventDefault();
                requestCode();
              }}
            >
              <label>
                Your name
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Amina Ahsan"
                  required
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  required
                />
              </label>
              {consentBox}
              {error && <div className="banner danger">{error}</div>}
              <button className="btn primary" disabled={busy} type="submit">
                {busy ? "Sending code…" : "Email me a code →"}
              </button>
              <button type="button" className="btn ghost" onClick={() => setMode("choose")}>← Back</button>
            </motion.form>
          ) : (
            <motion.form
              key="code"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.22 }}
              className="signin-actions"
              onSubmit={(e) => {
                e.preventDefault();
                verify();
              }}
            >
              <p className="signin-foot">We sent a 6-digit code to <b>{email}</b>. It expires in 10 minutes.</p>
              {devCode && <div className="banner">Development mode: no email service is set up, so your code is <b>{devCode}</b>.</div>}
              <label>
                Sign-in code
                <input
                  autoFocus
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  required
                />
              </label>
              {error && <div className="banner danger">{error}</div>}
              <button className="btn primary" disabled={busy} type="submit">
                {busy ? "Checking…" : "Enter Qadam →"}
              </button>
              <button type="button" className="btn ghost" disabled={busy} onClick={requestCode}>Send a new code</button>
              <button type="button" className="btn ghost" onClick={() => setMode("email")}>← Change email</button>
            </motion.form>
          )}
        </AnimatePresence>
      </motion.div>
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M23 12.2c0-.8-.1-1.6-.2-2.3H12v4.4h6.2c-.3 1.4-1.1 2.6-2.3 3.4v2.8h3.7c2.2-2 3.4-5 3.4-8.3z"/>
      <path fill="#34A853" d="M12 24c3.1 0 5.7-1 7.6-2.8l-3.7-2.8c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.8H1.8v3C3.7 21.3 7.5 24 12 24z"/>
      <path fill="#FBBC05" d="M5.6 14.7c-.2-.7-.4-1.4-.4-2.2s.1-1.5.4-2.2V7.4H1.8C1 8.9.5 10.6.5 12.5s.5 3.6 1.3 5.1l3.8-2.9z"/>
      <path fill="#EA4335" d="M12 5.2c1.7 0 3.2.6 4.4 1.7l3.3-3.3C17.7 1.8 15.1.8 12 .8 7.5.8 3.7 3.5 1.8 7.4l3.8 2.9c.9-2.8 3.4-4.8 6.4-5.1z"/>
    </svg>
  );
}
