import OnboardChat from "./OnboardChat";
import VoiceOnboard from "./VoiceOnboard";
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
  // Voice, CV and free-language onboarding need a working Gemini; otherwise the guided step chat still works.
  return (await geminiUsable()) ? <VoiceOnboard name={session.name} /> : <OnboardChat name={session.name} />;
}
