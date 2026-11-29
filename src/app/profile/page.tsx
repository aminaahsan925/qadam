import ProfileForm from "./ProfileForm";
import { getProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const profile = await getProfile();
  return (
    <main className="wrap">
      <div style={{ maxWidth: 680, marginBottom: 24 }}>
        <div className="eyebrow" style={{ color: "var(--brand)" }}>Step 1 · Your profile</div>
        <h1 className="display">Tell the agent about you.</h1>
        <p className="muted">
          Everything here feeds the matching engine. Be specific — a concrete achievement in your own words
          becomes the strongest line in every application the agent drafts.
        </p>
      </div>
      <ProfileForm initial={profile} />
    </main>
  );
}
