import { currentSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Landing from "./Landing";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await currentSession();
  if (session) redirect("/feed");
  return <Landing />;
}
