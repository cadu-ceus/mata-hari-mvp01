import Link from "next/link";
import { GoogleMark, Notice } from "./auth-ui";
import { Logo } from "./logo";
import { PrototypeBanner } from "./prototype-banner";

const MESSAGES = {
  login: {
    title: "See only what you are cleared to see.",
    text: "Each campaign stays in its own environment. Your role decides what opens.",
  },
  signup: {
    title: "Every account is approved by a person.",
    text: "An administrator checks each request, then assigns the role and the campaign.",
  },
};

/** "Mata" means eye. */
function Eye() {
  return (
    <svg viewBox="0 0 560 360" aria-hidden className="w-full max-w-md self-center">
      <g fill="none" stroke="#818cf8" strokeWidth="1.5">
        <path d="M10 180C90 60 185 10 280 10s190 50 270 170c-80 120-175 170-270 170S90 300 10 180Z" opacity=".35" />
        <path d="M50 180C120 82 200 42 280 42s160 40 230 138c-70 98-150 138-230 138S120 278 50 180Z" opacity=".55" />
        <path d="M92 180c58-74 122-106 188-106s130 32 188 106c-58 74-122 106-188 106S150 254 92 180Z" opacity=".8" />
        <circle cx="280" cy="180" r="78" />
        <circle cx="280" cy="180" r="54" />
      </g>
      <circle cx="280" cy="180" r="30" fill="#818cf8" />
    </svg>
  );
}

/** Two-column frame shared by the sign up and log in pages. */
export function AuthShell({
  side,
  title,
  intro,
  children,
}: {
  side: keyof typeof MESSAGES;
  title: string;
  intro: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <PrototypeBanner />
      <div className="grid flex-1 lg:grid-cols-[1fr_1.2fr]">
        <aside className="hidden flex-col justify-between gap-10 bg-sidebar p-11 text-white lg:flex">
          <Logo subtle />
          <Eye />
          <div className="max-w-md">
            <p className="text-balance text-2xl font-semibold tracking-tight">{MESSAGES[side].title}</p>
            <p className="mt-3 text-[15px] leading-relaxed text-sidebar-fg">{MESSAGES[side].text}</p>
          </div>
        </aside>
        <main className="flex items-center justify-center px-6 py-10">
          <div className="flex w-full max-w-[420px] flex-col gap-6">
            <div className="lg:hidden">
              <Logo />
            </div>
            <div>
              <h1 className="text-balance text-[28px] font-semibold leading-tight tracking-tight">{title}</h1>
              <p className="mt-2 text-pretty text-[15px] leading-relaxed text-muted">{intro}</p>
            </div>
            {children}
            <p className="text-center text-sm">
              <Link href="/privacy" className="text-muted hover:underline">
                Privacy policy
              </Link>
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}

/** A plain link on purpose: next/link would prefetch and start a login by itself. */
export function GoogleButton({ ready }: { ready: boolean }) {
  if (!ready) return <Notice tone="warn">Google sign-in is not connected yet.</Notice>;
  return (
    <a
      href="/login/google"
      className="flex min-h-[52px] items-center justify-center gap-3 rounded-xl border border-border bg-surface px-5 text-[15px] font-semibold transition-colors hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
    >
      <GoogleMark /> Continue with Google
    </a>
  );
}
