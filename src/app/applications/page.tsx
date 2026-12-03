import { redirect } from "next/navigation";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import { readQueue } from "@/lib/autoapply";
import Topbar from "../opportunity/[id]/Topbar";
import Chat from "../Chat";
import ApplicationsView from "./ApplicationsView";

export const dynamic = "force-dynamic";

export default async function ApplicationsPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  if (!(await profileFor(session)).own) redirect("/onboarding");
  const queue = await readQueue(session.email);
  return (
    <>
      <Topbar session={session} />
      <Chat />
      <ApplicationsView initial={queue.records} threshold={queue.threshold} />
    </>
  );
}
