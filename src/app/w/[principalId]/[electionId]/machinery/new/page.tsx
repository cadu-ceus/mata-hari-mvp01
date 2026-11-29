import { requireWorkspace } from "@/lib/access";
import { personOptions } from "@/lib/machinery-options";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Register personnel" };

export default async function NewPersonPage({ params }: PageProps<"/w/[principalId]/[electionId]/machinery/new">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "machinery", "manage");
  const options = await personOptions(user, { principalId, electionId });
  return <RegisterForm principalId={principalId} electionId={electionId} options={options} />;
}
