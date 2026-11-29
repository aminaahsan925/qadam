import ProfileForm from "./ProfileForm";
import { getProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const profile = await getProfile();
  return (
    <main className="wrap">
      <section className="lead" style={{ maxWidth: 680, marginBottom: 20 }}>
        <div className="kicker">Step 01 · Your profile</div>
        <h1>Tell the agent <em>about you.</em></h1>
        <p>
          Everything here feeds the matching engine. Be specific — a concrete achievement in your own words
          becomes the strongest line in every application the agent drafts.
        </p>
      </section>
      <ProfileForm initial={profile} />
    </main>
  );
}
