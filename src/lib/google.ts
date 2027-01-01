import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

/** "Continue with Google": OpenID Connect authorization code flow with PKCE. */

export type GoogleProfile = { sub: string; email: string; firstName: string; lastName: string };

/** Null until the Google credentials and a real SESSION_SECRET are set. */
export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret || !process.env.SESSION_SECRET) return null;
  return { clientId, clientSecret };
}

export const callbackUrl = (origin: string) => `${process.env.APP_URL ?? origin}/login/google/callback`;

const random = () => randomBytes(32).toString("base64url");

export function startGoogleLogin(clientId: string, redirectUri: string) {
  const checks = { state: random(), nonce: random(), verifier: random() };
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: checks.state,
    nonce: checks.nonce,
    code_challenge: createHash("sha256").update(checks.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
  }).toString();
  return { url: url.toString(), checks };
}

const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export async function finishGoogleLogin(input: {
  code: string;
  nonce: string;
  verifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}): Promise<GoogleProfile> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      code_verifier: input.verifier,
      redirect_uri: input.redirectUri,
      client_id: input.clientId,
      client_secret: input.clientSecret,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google refused the login code (${res.status}).`);
  const { id_token } = (await res.json()) as { id_token?: string };
  if (!id_token) throw new Error("Google sent no identity.");
  const { payload } = await jwtVerify(id_token, jwks, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: input.clientId,
    algorithms: ["RS256"],
  });
  if (payload.nonce !== input.nonce) throw new Error("The login does not match this browser.");
  if (!payload.sub || typeof payload.email !== "string" || payload.email_verified !== true) {
    throw new Error("Google has not confirmed this email address.");
  }
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 80) : "");
  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    firstName: text(payload.given_name),
    lastName: text(payload.family_name),
  };
}

export const isGmail = (email: string) => /^[^@\s]+@gmail\.com$/i.test(email);
