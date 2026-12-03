import OnboardChat from "./OnboardChat";
import VoiceOnboard from "./VoiceOnboard";
import QuickStart from "./QuickStart";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import { geminiUsable } from "@/lib/health";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  // Only a profile the student saved counts; the demo profile never skips onboarding.
  if ((await profileFor(session)).own) redirect("/feed");
  // Default: four screens of taps. Talking or a CV is one tap away (the guided chat when Gemini is off).
  const advanced = (await geminiUsable()) ? <VoiceOnboard name={session.name} /> : <OnboardChat name={session.name} />;
  return <QuickStart name={session.name} email={session.email} advanced={advanced} />;
}
