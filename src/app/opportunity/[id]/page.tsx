import DraftView from "./DraftView";
import { currentSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import Palette from "../../Palette";
import Topbar from "./Topbar";
import Chat from "../../Chat";

export const dynamic = "force-dynamic";

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const { id } = await params;
  return (
    <>
      <Topbar session={session} />
      <Chat />
      <DraftView id={id} />
    </>
  );
}
