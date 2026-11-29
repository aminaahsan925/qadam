import OnboardChat from "./OnboardChat";
import { currentSession } from "@/lib/auth";
import { getProfile } from "@/lib/store";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function OnboardingPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const profile = await getProfile();
  // If profile is already complete (not demo defaults), skip to feed
  if (profile.level && profile.field && profile.cgpa > 0 && profile.gradYear > 2000 && profile !== undefined) {
    redirect("/feed");
  }
  return <OnboardChat name={session.name} />;
}
