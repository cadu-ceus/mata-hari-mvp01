import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { resolveGoogleLogin } from "@/lib/accounts";
import { callbackUrl, finishGoogleLogin, googleConfig, isGmail } from "@/lib/google";
import { clearToken, readToken, setToken } from "@/lib/session";
import { newTotpSecret } from "@/lib/totp";

/** Google sends the person back here. */
export async function GET(request: NextRequest) {
  const go = (path: string) => NextResponse.redirect(new URL(path, process.env.APP_URL ?? request.nextUrl.origin));
  const config = googleConfig();
  const checks = await readToken("oauth");
  await clearToken("oauth");
  const params = request.nextUrl.searchParams;
  if (params.get("error") === "access_denied") return go("/login");
  const code = params.get("code");
  if (!config || !checks || !code || params.get("state") !== checks.state) return go("/login?notice=expired");

  let profile;
  try {
    profile = await finishGoogleLogin({
      ...config,
      code,
      nonce: checks.nonce,
      verifier: checks.verifier,
      redirectUri: callbackUrl(request.nextUrl.origin),
    });
  } catch (e) {
    console.error("[google]", (e as Error).message);
    return go("/login?notice=failed");
  }
  if (!isGmail(profile.email)) return go("/signup?notice=not_gmail");

  const outcome = await resolveGoogleLogin(await getDb(), profile);
  switch (outcome.kind) {
    case "user":
      await setToken("code", {
        uid: outcome.user.id,
        ...(outcome.user.totpSecret ? {} : { setupSecret: newTotpSecret() }),
      });
      return go("/login/code");
    case "signup":
      await setToken("signup", profile);
      return go("/signup/details");
    case "waiting":
      return go("/signup/waiting");
    default:
      return go(`/login?notice=${outcome.kind}`);
  }
}
