import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { TEAMS } from "@/lib/accounts";
import { readToken } from "@/lib/session";
import { DetailsForm } from "./details-form";

export const metadata = { title: "Your details" };

export default async function DetailsPage() {
  const profile = await readToken("signup");
  if (!profile) redirect("/signup");
  return (
    <AuthShell side="signup" title="Tell us who you are" intro="An administrator uses this to check your request.">
      <DetailsForm email={profile.email} firstName={profile.firstName} lastName={profile.lastName} teams={[...TEAMS]} />
    </AuthShell>
  );
}
