import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthShell, GoogleButton } from "@/components/auth-shell";
import { Notice } from "@/components/auth-ui";
import { getCurrentUser } from "@/lib/access";
import { googleConfig } from "@/lib/google";

export const metadata = { title: "Sign up" };

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  if (await getCurrentUser()) redirect("/");
  const { notice } = await searchParams;
  return (
    <AuthShell
      side="signup"
      title="Create your account"
      intro="Start with your Gmail account. There is no new password to remember."
    >
      {notice === "not_gmail" && (
        <Notice tone="bad">That is not a Gmail account. Choose one that ends in @gmail.com.</Notice>
      )}
      <GoogleButton ready={googleConfig() !== null} />
      <p className="text-sm leading-relaxed text-muted">
        Mata Hari asks Google only for your name, profile and Gmail address. We never see your Google password.
      </p>
      <p className="text-center text-[15px] text-muted">
        Already approved?{" "}
        <Link href="/login" className="font-medium text-brand hover:underline">
          Log in
        </Link>
      </p>
    </AuthShell>
  );
}
