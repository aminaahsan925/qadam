import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import { redirect } from "next/navigation";
import ProfileShell from "./ProfileShell";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const { profile } = await profileFor(session);
  return <ProfileShell session={session} initial={profile} />;
}
