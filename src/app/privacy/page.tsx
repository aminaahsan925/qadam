import Link from "next/link";

export const metadata = { title: "Privacy · Qadam" };

/**
 * Plain-language privacy notice. It describes what this codebase actually stores and
 * sends; update it whenever that changes, and have it reviewed before a public launch.
 */
export default function PrivacyPage() {
  const contact = process.env.CONTACT_EMAIL;
  return (
    <main className="legal">
      <p><Link href="/">← Qadam</Link></p>
      <h1>Privacy</h1>
      <p className="muted">Last updated 3 December 2026</p>

      <h2>What Qadam keeps</h2>
      <ul>
        <li><b>Your account:</b> your email address, name, how you signed in (Google or an emailed code) and when you accepted these terms.</li>
        <li><b>Your profile:</b> degree, field, CGPA, city, province, skills, languages, goals, achievements, and the text of your CV if you upload one. If you choose to add them: birth year, gender, domicile and English test score, used only to check programme rules.</li>
        <li><b>Reminders:</b> whether you want email or WhatsApp reminders, your WhatsApp number if you add one, and when we last sent one.</li>
        <li><b>Your applications:</b> the list of opportunities prepared for you and the status you set for each (submitted, interview, result).</li>
        <li><b>On your phone:</b> pages you open are saved in your browser so they work offline. Signing out or deleting your account removes them; on a shared phone, always sign out.</li>
        <li><b>Posts you check:</b> the opportunity read from the post. If it is shared with other students after review, it carries no information about you; a one-way code lets us count each student once.</li>
      </ul>
      <p>Drafts and preparation plans are cached for at most 7 days, then deleted automatically. Sign-in codes expire after 10 minutes.</p>

      <h2>Who else handles it</h2>
      <ul>
        <li><b>Google Gemini</b> reads your profile, CV, screenshots, voice notes and chat messages to match, explain and coach. Google&apos;s API terms apply.</li>
        <li><b>Upstash</b> (database) and <b>Vercel</b> (hosting) store and serve the data above.</li>
        <li><b>Google (Gmail)</b> or <b>Brevo</b>, whichever this deployment uses, sends confirmation and reminder emails. <b>Meta (WhatsApp)</b> delivers WhatsApp reminders, only if you turn them on.</li>
        <li><b>Google Sign-In</b> tells us your name and verified email, if you choose it.</li>
      </ul>
      <p>We don&apos;t sell your data or show ads. Qadam never submits an application for you; you do that yourself on the official site.</p>

      <h2>Your choices</h2>
      <ul>
        <li>On your <Link href="/profile">profile page</Link> you can download everything we keep, or delete your account. Deleting removes your profile, reminders and application list and signs you out on every device.</li>
        <li>Every reminder has a one-click unsubscribe link.</li>
        <li>If you are under 18, use Qadam with a parent or guardian&apos;s agreement.</li>
      </ul>
      {contact && <p>Questions: <a href={`mailto:${contact}`}>{contact}</a></p>}
    </main>
  );
}
