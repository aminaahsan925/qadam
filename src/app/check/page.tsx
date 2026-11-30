import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import Topbar from "../opportunity/[id]/Topbar";
import Chat from "../Chat";
import CheckPost from "./CheckPost";

export const dynamic = "force-dynamic";

export default async function CheckPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in?next=/check");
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
