import { NextResponse, type NextRequest } from "next/server";
import { callbackUrl, googleConfig, startGoogleLogin } from "@/lib/google";
import { setToken } from "@/lib/session";

/** Sends the person to Google. */
export async function GET(request: NextRequest) {
  const config = googleConfig();
  if (!config) return NextResponse.redirect(new URL("/login", request.url));
  const { url, checks } = startGoogleLogin(config.clientId, callbackUrl(request.nextUrl.origin));
  await setToken("oauth", checks);
  return NextResponse.redirect(url);
}
