import OnboardChat from "./OnboardChat";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  // Only a profile the student saved counts; the demo profile never skips onboarding.
  if ((await profileFor(session)).own) redirect("/feed");
  return <OnboardChat name={session.name} />;
}
