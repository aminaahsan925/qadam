import { notFound, redirect } from "next/navigation";
import { currentSession } from "@/lib/auth";
import { isAdmin, readAllShared } from "@/lib/community";
import Topbar from "../../opportunity/[id]/Topbar";
import Moderation from "./Moderation";

export const dynamic = "force-dynamic";

export default async function AdminCommunityPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in?next=/admin/community");
  if (!isAdmin(session.email)) notFound();
  const items = await readAllShared();
  return (
    <>
      <Topbar session={session} />
      <main className="admin-page">
        <h1>Shared posts</h1>
        <p className="muted">Nothing students share reaches anyone else until it is approved here. Open the official page and check it is real, still open, and free to apply before approving.</p>
        <Moderation initial={items} />
      </main>
    </>
  );
}
