import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import Topbar from "../opportunity/[id]/Topbar";
import Chat from "../Chat";
import RemindersView from "./RemindersView";

export const dynamic = "force-dynamic";

export default async function RemindersPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  if (!(await profileFor(session)).own) redirect("/onboarding");
  return (
    <>
      <Topbar session={session} />
      <Chat />
      <RemindersView />
    </>
  );
}
