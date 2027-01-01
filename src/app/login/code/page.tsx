import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import QRCode from "qrcode";
import { getDb, schema } from "@/db";
import { AuthShell } from "@/components/auth-shell";
import { readToken } from "@/lib/session";
import { totpUri } from "@/lib/totp";
import { CodeForm } from "./code-form";

export const metadata = { title: "Login code" };

export default async function CodePage() {
  const waiting = await readToken("code");
  if (!waiting) redirect("/login?notice=expired");
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, waiting.uid)).limit(1);
  if (!user) redirect("/login");

  if (!user.totpSecret && waiting.setupSecret) {
    const qr = await QRCode.toDataURL(totpUri(waiting.setupSecret, user.email), { width: 360, margin: 2 });
    return (
      <AuthShell
        side="login"
        title="Set up your login code"
        intro="You do this once. Scan the square with an authenticator app, such as Google Authenticator, then type the code it shows."
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a generated data URL has nothing to optimise */}
        <img src={qr} alt="QR code for your authenticator app" width={180} height={180} className="self-center rounded-xl border border-border" />
        <details className="text-sm text-muted">
          <summary className="cursor-pointer text-center font-medium text-brand">I cannot scan it</summary>
          <p className="mt-3">Type this key into the app instead:</p>
          <p className="mt-1 break-all font-mono text-fg">{waiting.setupSecret.match(/.{1,4}/g)!.join(" ")}</p>
        </details>
        <CodeForm label="Finish and log in" />
      </AuthShell>
    );
  }
  return (
    <AuthShell side="login" title="Enter your login code" intro="Open your authenticator app and type the code for Mata Hari.">
      <CodeForm label="Verify and log in" />
      <p className="text-center text-[15px] text-muted">Lost your phone? Ask your administrator to reset this step.</p>
    </AuthShell>
  );
}
