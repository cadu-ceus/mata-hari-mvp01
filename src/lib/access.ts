import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Election, Principal, User } from "@/db/schema";
import { readSession } from "./session";
import { can, GLOBAL_ROLES, type Action, type Area } from "./roles";

/**
 * Principal isolation lives here. Pages never query principal-scoped tables
 * directly: they first call requireWorkspace(), which proves the signed-in
 * user may enter that principal and election, and then use the returned ids
 * in every query.
 */

export const getCurrentUser = cache(async (): Promise<User | null> => {
  const session = await readSession();
  if (!session) return null;
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, session.uid)).limit(1);
  return user && user.isActive ? user : null;
});

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function accessiblePrincipalIds(user: User): Promise<string[] | "all"> {
  if (GLOBAL_ROLES.includes(user.role)) return "all";
  const db = await getDb();
  const rows = await db
    .select({ id: schema.userPrincipalAccess.principalId })
    .from(schema.userPrincipalAccess)
    .where(eq(schema.userPrincipalAccess.userId, user.id));
  return rows.map((r) => r.id);
}

export async function listAccessiblePrincipals(user: User) {
  const db = await getDb();
  const ids = await accessiblePrincipalIds(user);
  if (ids !== "all" && ids.length === 0) return [];
  const where =
    ids === "all"
      ? eq(schema.principals.isActive, true)
      : and(eq(schema.principals.isActive, true), inArray(schema.principals.id, ids));
  const principals = await db.select().from(schema.principals).where(where).orderBy(asc(schema.principals.code));
  if (principals.length === 0) return [];
  const elections = await db
    .select()
    .from(schema.elections)
    .where(
      inArray(
        schema.elections.principalId,
        principals.map((p) => p.id),
      ),
    )
    .orderBy(desc(schema.elections.electionDate));
  return principals.map((p) => ({ ...p, elections: elections.filter((e) => e.principalId === p.id) }));
}

export class AccessDenied extends Error {}

/** Throws AccessDenied unless the user may enter this principal. */
export async function assertPrincipalAccess(user: User, principalId: string) {
  const ids = await accessiblePrincipalIds(user);
  if (ids !== "all" && !ids.includes(principalId)) throw new AccessDenied("principal");
}

export type Workspace = { user: User; principal: Principal; election: Election };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const loadWorkspace = cache(async (principalId: string, electionId: string): Promise<Workspace> => {
  const user = await requireUser();
  if (!UUID.test(principalId) || !UUID.test(electionId)) notFound();
  try {
    await assertPrincipalAccess(user, principalId);
  } catch {
    // Do not reveal whether the principal exists.
    notFound();
  }
  const db = await getDb();
  const [principal] = await db.select().from(schema.principals).where(eq(schema.principals.id, principalId)).limit(1);
  const [election] = await db
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.id, electionId), eq(schema.elections.principalId, principalId)))
    .limit(1);
  if (!principal || !election) notFound();
  return { user, principal, election };
});

/** Load a workspace and require a permission on one area; otherwise show the forbidden page. */
export async function requireWorkspace(principalId: string, electionId: string, area: Area, action: Action = "view") {
  const ws = await loadWorkspace(principalId, electionId);
  if (!can(ws.user.role, area, action)) redirect(`/w/${principalId}/${electionId}/forbidden?area=${area}`);
  return ws;
}

export function workspacePath(principalId: string, electionId: string, area = "") {
  return `/w/${principalId}/${electionId}${area ? `/${area}` : ""}`;
}
