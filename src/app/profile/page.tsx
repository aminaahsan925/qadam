import ProfileForm from "./ProfileForm";
import { getProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const profile = await getProfile();
  return (
    <main className="wrap">
      <h1>Your profile</h1>
      <p className="muted">The agent matches opportunities against these details. Everything stays on the server for this demo.</p>
      <ProfileForm initial={profile} />
    </main>
  );
}
