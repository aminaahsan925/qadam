import RehearseView from "./RehearseView";
import { currentSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export default async function RehearsePage({ params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const { id } = await params;
  return <RehearseView id={id} studentName={session.name} />;
}
