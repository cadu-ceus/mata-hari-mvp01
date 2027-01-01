import "server-only";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { cookies } from "next/headers";

/**
 * Signed cookies. Each kind has its own cookie and its own "audience", so a
 * half-finished login can never be replayed as a full session.
 */
const KINDS = {
  /** Fully signed in. */
  session: { cookie: "mh_session", maxAge: 60 * 60 * 8 },
  /** On the way to Google and back. */
  oauth: { cookie: "mh_oauth", maxAge: 60 * 10 },
  /** Google confirmed the Gmail address; the sign-up form is not sent yet. */
  signup: { cookie: "mh_signup", maxAge: 60 * 30 },
  /** Google confirmed an approved account; the 6-digit code is still missing. */
  code: { cookie: "mh_code", maxAge: 60 * 10 },
} as const;

type Payloads = {
  session: { uid: string };
  oauth: { state: string; nonce: string; verifier: string };
  signup: { sub: string; email: string; firstName: string; lastName: string };
  code: { uid: string; setupSecret?: string };
};
export type TokenKind = keyof Payloads;
export type Session = Payloads["session"];

/** SESSION_SECRET, or a public fallback that is only acceptable while no real accounts exist. */
export function sessionSecret() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.GOOGLE_CLIENT_ID) throw new Error("SESSION_SECRET is required when Google sign-in is on.");
  if (!s && process.env.VERCEL_ENV === "production") {
    console.warn("[session] SESSION_SECRET is not set; using the prototype fallback secret.");
  }
  return s ?? "mata-hari-prototype-dev-secret-change-me";
}
const key = () => new TextEncoder().encode(sessionSecret());

export async function signToken<K extends TokenKind>(kind: K, payload: Payloads[K]) {
  return new SignJWT(payload as unknown as JWTPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(`mh:${kind}`)
    .setIssuedAt()
    .setExpirationTime(`${KINDS[kind].maxAge}s`)
    .sign(key());
}

export async function verifyToken<K extends TokenKind>(kind: K, token: string): Promise<Payloads[K] | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { audience: `mh:${kind}`, algorithms: ["HS256"] });
    return payload as unknown as Payloads[K];
  } catch {
    return null;
  }
}

export async function setToken<K extends TokenKind>(kind: K, payload: Payloads[K]) {
  (await cookies()).set(KINDS[kind].cookie, await signToken(kind, payload), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: KINDS[kind].maxAge,
  });
}

export async function readToken<K extends TokenKind>(kind: K): Promise<Payloads[K] | null> {
  const token = (await cookies()).get(KINDS[kind].cookie)?.value;
  return token ? verifyToken(kind, token) : null;
}

export async function clearToken(kind: TokenKind) {
  (await cookies()).delete(KINDS[kind].cookie);
}

export const createSession = (uid: string) => setToken("session", { uid });
export const readSession = () => readToken("session");
export const destroySession = () => clearToken("session");
