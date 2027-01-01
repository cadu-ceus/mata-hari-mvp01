import "server-only";
import { and, asc, eq, inArray, isNull, lt, ne, notLike, or, sql } from "drizzle-orm";
import { schema, type DB } from "@/db";
import { DEMO_EMAIL_DOMAIN } from "@/db/seed";
import type { AccessRequest, Role, User } from "@/db/schema";
import { logAudit } from "./audit";
import type { GoogleProfile } from "./google";
import { can, GLOBAL_ROLES, ROLE_LABELS } from "./roles";
import { decryptSecret, encryptSecret, matchTotp } from "./totp";

/**
 * Real accounts: sign-up requests, approval by an administrator, login codes.
 * Demo accounts share the sample data but are kept out of everything here.
 */

export const TEAMS = ["The Machinery", "The Watchers", "The Poll", "The Verifier", "I am not sure"] as const;

export const isDemoUser = (user: Pick<User, "email">) => user.email.endsWith(`@${DEMO_EMAIL_DOMAIN}`);

/** Demo administrators are open to anyone with the demo code, so they never manage real accounts. */
export const canManageAccounts = (user: User) => can(user.role, "users", "manage") && !isDemoUser(user);
export const canSeeAccounts = (user: User) => can(user.role, "users") && !isDemoUser(user);

export class AccountError extends Error {}

/* Signing in ------------------------------------------------------------- */

export type LoginOutcome =
  | { kind: "user"; user: User }
  | { kind: "signup" }
  | { kind: "waiting" }
  | { kind: "declined" }
  | { kind: "inactive" };

/** Decides what a person whom Google has just confirmed may do next. */
export async function resolveGoogleLogin(db: DB, profile: GoogleProfile): Promise<LoginOutcome> {
  const [known] = await db.select().from(schema.users).where(eq(schema.users.googleSub, profile.sub)).limit(1);
  if (known) return known.isActive ? { kind: "user", user: known } : { kind: "inactive" };

  // The first administrator has nobody to approve them, so ADMIN_EMAIL names them.
  const first = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (first && profile.email === first) {
    const [user] = await db
      .insert(schema.users)
      .values({
        name: `${profile.firstName} ${profile.lastName}`.trim() || "Administrator",
        email: profile.email,
        role: "system_admin",
        googleSub: profile.sub,
      })
      .onConflictDoNothing()
      .returning();
    if (!user) return { kind: "inactive" };
    await logAudit(db, {
      userId: user.id,
      module: "system",
      action: "account.first_admin",
      entityType: "user",
      entityId: user.id,
      summary: `${user.name} became the first System Administrator`,
    });
    return { kind: "user", user };
  }

  const [request] = await db
    .select({ status: schema.accessRequests.status })
    .from(schema.accessRequests)
    .where(eq(schema.accessRequests.googleSub, profile.sub))
    .limit(1);
  if (!request) return { kind: "signup" };
  return { kind: request.status === "rejected" ? "declined" : "waiting" };
}

const MAX_TRIES = 5;

/**
 * Checks a 6-digit code. Counting the try and checking the lock is one
 * statement, so parallel guesses cannot get past the limit.
 */
export async function checkLoginCode(db: DB, userId: string, code: string, setupSecret?: string, now = Date.now()) {
  const u = schema.users;
  const at = new Date(now);
  const [user] = await db
    .update(u)
    .set({
      totpFailures: sql`case when ${u.totpFailures} + 1 >= ${MAX_TRIES} then 0 else ${u.totpFailures} + 1 end`,
      totpLockedUntil: sql`case when ${u.totpFailures} + 1 >= ${MAX_TRIES} then ${new Date(now + 15 * 60_000).toISOString()}::timestamptz else null end`,
    })
    .where(and(eq(u.id, userId), eq(u.isActive, true), or(isNull(u.totpLockedUntil), lt(u.totpLockedUntil, at))))
    .returning();
  if (!user) throw new AccountError("Too many wrong codes. Wait 15 minutes, then try again.");

  const secret = user.totpSecret ? decryptSecret(user.totpSecret) : setupSecret;
  if (!secret) throw new AccountError("Start again from the log in page.");
  const step = matchTotp(secret, code, now);
  if (step === null) {
    throw new AccountError(
      user.totpLockedUntil
        ? "Too many wrong codes. Wait 15 minutes, then try again."
        : "That code is not right. Use the newest code in your app.",
    );
  }
  const [done] = await db
    .update(u)
    .set({
      totpSecret: user.totpSecret ?? encryptSecret(secret),
      totpLastStep: step,
      totpFailures: 0,
      totpLockedUntil: null,
      lastSignInAt: at,
    })
    .where(
      and(
        eq(u.id, userId),
        lt(u.totpLastStep, step),
        user.totpSecret ? eq(u.totpSecret, user.totpSecret) : isNull(u.totpSecret),
      ),
    )
    .returning();
  if (!done) throw new AccountError("That code was already used. Wait for the next one.");
  await logAudit(db, {
    userId,
    module: "system",
    action: user.totpSecret ? "auth.sign_in" : "auth.first_sign_in",
    summary: `${user.name} signed in`,
  });
  return done;
}

/* Signing up ------------------------------------------------------------- */

export async function submitAccessRequest(
  db: DB,
  profile: { sub: string; email: string },
  details: { firstName: string; lastName: string; team: string; referredBy: string },
) {
  const [request] = await db
    .insert(schema.accessRequests)
    .values({ ...details, googleSub: profile.sub, email: profile.email, consentAt: new Date() })
    .onConflictDoNothing()
    .returning();
  if (!request) return; // Already sent, for example by pressing the button twice.
  await logAudit(db, {
    userId: null,
    module: "system",
    action: "account.requested",
    entityType: "access_request",
    entityId: request.id,
    summary: `${request.firstName} ${request.lastName} asked for an account`,
  });
}

/* Administration --------------------------------------------------------- */

export type Grant = { role: Role; principalIds: string[]; confirmed: boolean };

/** Checks a role and its campaigns, and returns the campaigns to store. */
async function checkGrant(db: DB, grant: Grant) {
  if (GLOBAL_ROLES.includes(grant.role)) {
    if (!grant.confirmed) throw new AccountError("Confirm that this person may open every campaign.");
    return [];
  }
  const ids = [...new Set(grant.principalIds)];
  if (ids.length === 0) throw new AccountError("Choose at least one campaign.");
  const found = await db.select({ id: schema.principals.id }).from(schema.principals).where(inArray(schema.principals.id, ids));
  if (found.length !== ids.length) throw new AccountError("That campaign does not exist.");
  return ids;
}

function requireManager(admin: User) {
  if (!canManageAccounts(admin)) throw new AccountError("Only a System Administrator can do this.");
}

const describe = (grant: Grant, count: number) =>
  `${ROLE_LABELS[grant.role]} (${GLOBAL_ROLES.includes(grant.role) ? "every campaign" : `${count} campaign${count === 1 ? "" : "s"}`})`;

export async function approveAccessRequest(db: DB, admin: User, requestId: string, grant: Grant) {
  requireManager(admin);
  return db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    const principalIds = await checkGrant(tx, grant);
    // A declined request can still be approved later.
    const [request] = await tx
      .update(schema.accessRequests)
      .set({ status: "approved", decidedBy: admin.id, decidedAt: new Date() })
      .where(and(eq(schema.accessRequests.id, requestId), ne(schema.accessRequests.status, "approved")))
      .returning();
    if (!request) throw new AccountError("Someone already approved this request.");
    const [user] = await tx
      .insert(schema.users)
      .values({
        name: `${request.firstName} ${request.lastName}`,
        email: request.email,
        role: grant.role,
        googleSub: request.googleSub,
      })
      .onConflictDoNothing()
      .returning();
    if (!user) throw new AccountError("An account with this Gmail address already exists.");
    if (principalIds.length) {
      await tx.insert(schema.userPrincipalAccess).values(principalIds.map((principalId) => ({ userId: user.id, principalId })));
    }
    await logAudit(tx, {
      userId: admin.id,
      module: "system",
      action: "account.approved",
      entityType: "user",
      entityId: user.id,
      summary: `${admin.name} approved ${user.name} as ${describe(grant, principalIds.length)}`,
      details: { role: grant.role, principalIds },
    });
    return user;
  });
}

export async function declineAccessRequest(db: DB, admin: User, requestId: string) {
  requireManager(admin);
  await db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    const [request] = await tx
      .update(schema.accessRequests)
      .set({ status: "rejected", decidedBy: admin.id, decidedAt: new Date() })
      .where(and(eq(schema.accessRequests.id, requestId), eq(schema.accessRequests.status, "pending")))
      .returning();
    if (!request) throw new AccountError("Someone already decided this request.");
    await logAudit(tx, {
      userId: admin.id,
      module: "system",
      action: "account.declined",
      entityType: "access_request",
      entityId: request.id,
      summary: `${admin.name} declined ${request.firstName} ${request.lastName}`,
    });
  });
}

export async function updateAccount(db: DB, admin: User, userId: string, grant: Grant, isActive: boolean) {
  requireManager(admin);
  await db.transaction(async (raw) => {
    const tx = raw as unknown as DB;
    const principalIds = await checkGrant(tx, grant);
    // Lock every real administrator, so two people cannot remove each other at the same moment.
    const admins = await tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(
        and(
          eq(schema.users.role, "system_admin"),
          eq(schema.users.isActive, true),
          notLike(schema.users.email, `%@${DEMO_EMAIL_DOMAIN}`),
        ),
      )
      .orderBy(asc(schema.users.id))
      .for("update");
    if (!admins.some((a) => a.id === admin.id)) throw new AccountError("You are no longer a System Administrator.");
    const staysAdmin = grant.role === "system_admin" && isActive;
    if (!staysAdmin && admins.every((a) => a.id === userId)) {
      throw new AccountError("This is the last System Administrator. Appoint another one first.");
    }
    const [target] = await tx.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
    if (!target || isDemoUser(target)) throw new AccountError("Demo accounts cannot be changed.");
    await tx.update(schema.users).set({ role: grant.role, isActive }).where(eq(schema.users.id, userId));
    await tx.delete(schema.userPrincipalAccess).where(eq(schema.userPrincipalAccess.userId, userId));
    if (principalIds.length) {
      await tx.insert(schema.userPrincipalAccess).values(principalIds.map((principalId) => ({ userId, principalId })));
    }
    await logAudit(tx, {
      userId: admin.id,
      module: "system",
      action: "account.updated",
      entityType: "user",
      entityId: userId,
      summary: `${admin.name} set ${target.name} to ${describe(grant, principalIds.length)}${isActive ? "" : ", login turned off"}`,
      details: { before: { role: target.role, isActive: target.isActive }, after: { role: grant.role, isActive, principalIds } },
    });
  });
}

/** For a lost phone: the person sets up a new code at their next login. */
export async function resetLoginCode(db: DB, admin: User, userId: string) {
  requireManager(admin);
  const [target] = await db
    .update(schema.users)
    .set({ totpSecret: null, totpFailures: 0, totpLockedUntil: null })
    .where(and(eq(schema.users.id, userId), notLike(schema.users.email, `%@${DEMO_EMAIL_DOMAIN}`)))
    .returning();
  if (!target) throw new AccountError("Demo accounts have no login code.");
  await logAudit(db, {
    userId: admin.id,
    module: "system",
    action: "account.code_reset",
    entityType: "user",
    entityId: userId,
    summary: `${admin.name} reset the login code of ${target.name}`,
  });
}

/** Requests that still need attention first, then the declined ones. */
export async function listAccessRequests(db: DB): Promise<AccessRequest[]> {
  return db
    .select()
    .from(schema.accessRequests)
    .where(ne(schema.accessRequests.status, "approved"))
    .orderBy(asc(schema.accessRequests.status), asc(schema.accessRequests.createdAt));
}
