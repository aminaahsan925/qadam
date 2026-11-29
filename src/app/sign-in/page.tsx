import SignInForm from "./SignInForm";
import { currentSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  if (await currentSession()) redirect("/feed");
  return <SignInForm />;
}
