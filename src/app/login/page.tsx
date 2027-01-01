import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, GoogleButton } from "@/components/auth-shell";
import { Notice } from "@/components/auth-ui";
import { getCurrentUser } from "@/lib/access";
import { demoPageOpen } from "@/lib/demo";
import { googleConfig } from "@/lib/google";

export const metadata = { title: "Log in" };

const NOTICES: Record<string, string> = {
  declined: "An administrator declined this request. Ask the person who invited you if you think that is a mistake.",
  inactive: "This account is turned off. Ask your administrator.",
  expired: "That took too long. Please log in again.",
  failed: "Google could not confirm your account. Please try again.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/");
  const { notice } = await searchParams;
  const text = typeof notice === "string" && Object.hasOwn(NOTICES, notice) ? NOTICES[notice] : null;
  return (
    <AuthShell side="login" title="Log in" intro="Use the Gmail account an administrator approved.">
      {text && <Notice tone="bad">{text}</Notice>}
      <GoogleButton ready={googleConfig() !== null} />
      <p className="text-center text-[15px] text-muted">
        New to Mata Hari?{" "}
        <Link href="/signup" className="font-medium text-brand hover:underline">
          Sign up
        </Link>
      </p>
      {demoPageOpen() && (
        <p className="border-t border-border pt-5 text-center text-sm text-muted">
          Only looking around?{" "}
          <Link href="/demo" className="font-medium text-brand hover:underline">
            Use a demo account
          </Link>
        </p>
      )}
    </AuthShell>
  );
}
