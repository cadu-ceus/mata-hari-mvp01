import { NextResponse, type NextRequest } from "next/server";

/** Optimistic check only: real authorisation happens in src/lib/access.ts. */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("mh_session")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|signup|demo|privacy|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
