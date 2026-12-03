import Link from "next/link";

export const metadata = { title: "Terms · Qadam" };

export default function TermsPage() {
  return (
    <main className="legal">
      <p><Link href="/">← Qadam</Link></p>
      <h1>Terms</h1>
      <p className="muted">Last updated 3 December 2026</p>

      <h2>What Qadam is</h2>
      <p>
        Qadam helps you find scholarships, internships and other opportunities and prepare your applications. It is a free student
        tool, not an agent or consultancy: it never applies on your behalf and never asks you for money.
      </p>

      <h2>Check everything on the official page</h2>
      <p>
        Listings come from public websites, news feeds and posts other students share. Deadlines, eligibility and funding can be
        wrong or change. Always confirm them on the organisation&apos;s official website before you apply or send any document.
        A listing on Qadam is not an endorsement.
      </p>

      <h2>Drafts are a starting point</h2>
      <p>
        Plans, outlines and feedback are generated with AI and can be wrong. What you submit must be your own work and true.
        Many programmes disqualify applicants who submit AI-written essays as their own.
      </p>

      <h2>Sharing posts</h2>
      <p>
        When you check a post, the opportunity in it may be shown to other students after a moderator reviews it. Don&apos;t share
        posts that contain anyone&apos;s personal details. Report anything that looks like a scam.
      </p>

      <h2>Your account</h2>
      <p>
        You must be 18 or older, or have a parent or guardian&apos;s agreement. You can delete your account at any time from your
        profile page. See the <Link href="/privacy">privacy policy</Link> for what we keep.
      </p>
    </main>
  );
}
