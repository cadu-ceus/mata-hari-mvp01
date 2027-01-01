import Link from "next/link";
import { Check } from "lucide-react";
import { AuthShell } from "@/components/auth-shell";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = { title: "Waiting for approval" };

const STEPS = [
  { title: "Gmail confirmed", text: "Google confirmed your address.", state: "done" },
  { title: "Administrator review", text: "They confirm who you are, then set your role and campaign.", state: "now" },
  { title: "Log in", text: "You set up your login code the first time.", state: "next" },
] as const;

export default function WaitingPage() {
  return (
    <AuthShell
      side="signup"
      title="Your request is with an administrator"
      intro="You can close this page. To see the decision, come back and log in with Google."
    >
      <ol className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-5">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-3.5">
            <span
              className={cn(
                "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border text-[13px] font-semibold",
                s.state === "done" && "border-ok bg-ok-soft text-ok",
                s.state === "now" && "border-brand bg-brand-soft text-brand",
                s.state === "next" && "border-border text-muted",
              )}
            >
              {s.state === "done" ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <div>
              <p className="mt-1 text-[15px] font-semibold">{s.title}</p>
              <p className="text-sm text-muted">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <Link href="/login" className={buttonVariants({ variant: "secondary", size: "lg" })}>
        Back to log in
      </Link>
    </AuthShell>
  );
}
