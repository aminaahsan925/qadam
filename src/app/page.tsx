import { currentSession } from "@/lib/auth";
import Landing from "./Landing";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await currentSession();
  return <Landing signedIn={!!session} />;
}
