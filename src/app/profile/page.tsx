import ProfileForm from "./ProfileForm";
import { getProfile } from "@/lib/store";
import { currentSession, currentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import ProfileShell from "./ProfileShell";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const user = await currentUser();
  const profile = user?.profile ?? (await getProfile());
  return <ProfileShell session={session} initial={profile} />;
}
