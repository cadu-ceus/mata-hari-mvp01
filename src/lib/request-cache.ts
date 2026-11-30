import { cache } from "react";
import type { Scope } from "./machinery";

/**
 * Memoise a scoped loader for the length of one request (React `cache`).
 * A workspace page renders its layouts and the page itself separately, and several
 * of them ask for the same data (geography, levels, the watchers bundle, ...).
 * React's cache compares arguments by identity, so the scope object is split into
 * its two ids. Outside a render (server actions, route handlers) this is a plain call.
 */
export function cacheByScope<A extends unknown[], R>(fn: (scope: Scope, ...rest: A) => Promise<R>) {
  const cached = cache((principalId: string, electionId: string, ...rest: A) => fn({ principalId, electionId }, ...rest));
  return (scope: Scope, ...rest: A) => cached(scope.principalId, scope.electionId, ...rest);
}
