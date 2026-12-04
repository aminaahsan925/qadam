import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import Topbar from "../opportunity/[id]/Topbar";
import Chat from "../Chat";
import CheckPost from "./CheckPost";

export const dynamic = "force-dynamic";

export default async function CheckPage({ searchParams }: { searchParams: Promise<{ text?: string }> }) {
  const session = await currentSession();
  const { text } = await searchParams;
  // Keep the post the student pasted on the landing page through sign-in.
  const back = text ? `/check?text=${encodeURIComponent(text.slice(0, 2000))}` : "/check";
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(back)}`);
  const { profile, own } = await profileFor(session);
  if (!own) redirect("/onboarding");
  return (
    <>
      <Topbar session={session} />
      <Chat />
      <CheckPost initialLang={profile.language ?? "roman"} />
    </>
  );
}
