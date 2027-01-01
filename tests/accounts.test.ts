import { beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  approveAccessRequest,
  canManageAccounts,
  checkLoginCode,
  declineAccessRequest,
  listAccessRequests,
  resetLoginCode,
  resolveGoogleLogin,
  submitAccessRequest,
  updateAccount,
} from "@/lib/accounts";
import { isGmail } from "@/lib/google";
import { signToken, verifyToken } from "@/lib/session";
import { decryptSecret, encryptSecret, matchTotp, newTotpSecret, totpCode, totpStep } from "@/lib/totp";

let db: Awaited<ReturnType<typeof getDb>>;
let admin: typeof schema.users.$inferSelect;
let principalA: string;

const person = (handle: string) => ({ sub: `google-${handle}`, email: `${handle}@gmail.com`, firstName: "Test", lastName: handle });
const details = { team: "The Watchers", referredBy: "Grace Soriano" };
const watcher = () => ({ role: "watcher_admin" as const, principalIds: [principalA], confirmed: false });
const sysadmin = { role: "system_admin" as const, principalIds: [], confirmed: true };

async function request(handle: string) {
  const p = person(handle);
  await submitAccessRequest(db, p, { firstName: p.firstName, lastName: p.lastName, ...details });
  const [row] = await db.select().from(schema.accessRequests).where(eq(schema.accessRequests.googleSub, p.sub));
  return row;
}

beforeAll(async () => {
  vi.stubEnv("ADMIN_EMAIL", "First.Admin@gmail.com");
  db = await getDb();
  const outcome = await resolveGoogleLogin(db, person("first.admin"));
  if (outcome.kind !== "user") throw new Error(outcome.kind);
  admin = outcome.user;
  principalA = (await db.select().from(schema.principals).where(eq(schema.principals.code, "PRN-A")))[0].id;
});

describe("signing up", () => {
  it("makes ADMIN_EMAIL the first administrator, once", async () => {
    expect(admin.role).toBe("system_admin");
    const again = await resolveGoogleLogin(db, person("first.admin"));
    expect(again).toMatchObject({ kind: "user", user: { id: admin.id } });
    // Another Google identity with the same address cannot take the account over.
    expect(await resolveGoogleLogin(db, { ...person("first.admin"), sub: "other" })).toEqual({ kind: "inactive" });
  });

  it("only accepts addresses that end in @gmail.com", () => {
    expect(isGmail("rina@gmail.com")).toBe(true);
    for (const bad of ["rina@example.com", "rina@gmail.com.example.com", "rina@notgmail.com", "a@b@gmail.com"]) expect(isGmail(bad)).toBe(false);
  });

  it("keeps people out until an administrator approves them", async () => {
    expect(await resolveGoogleLogin(db, person("ana"))).toEqual({ kind: "signup" });
    const req = await request("ana");
    await request("ana");
    expect((await listAccessRequests(db)).filter((r) => r.email === "ana@gmail.com")).toHaveLength(1);
    expect(await resolveGoogleLogin(db, person("ana"))).toEqual({ kind: "waiting" });

    const user = await approveAccessRequest(db, admin, req.id, watcher());
    expect(await resolveGoogleLogin(db, person("ana"))).toMatchObject({ kind: "user", user: { role: "watcher_admin" } });
    const grants = await db.select().from(schema.userPrincipalAccess).where(eq(schema.userPrincipalAccess.userId, user.id));
    expect(grants.map((g) => g.principalId)).toEqual([principalA]);
    await expect(approveAccessRequest(db, admin, req.id, watcher())).rejects.toThrow("already approved");
    const [log] = await db
      .select()
      .from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.action, "account.approved"), eq(schema.auditLogs.entityId, user.id)));
    expect(log.userId).toBe(admin.id);
  });

  it("lets a declined request be approved later", async () => {
    const req = await request("ben");
    await declineAccessRequest(db, admin, req.id);
    expect(await resolveGoogleLogin(db, person("ben"))).toEqual({ kind: "declined" });
    await approveAccessRequest(db, admin, req.id, watcher());
    expect((await resolveGoogleLogin(db, person("ben"))).kind).toBe("user");
  });

  it("needs a campaign, or a confirmation for roles that open every campaign", async () => {
    const req = await request("cora");
    await expect(approveAccessRequest(db, admin, req.id, { ...watcher(), principalIds: [] })).rejects.toThrow("campaign");
    await expect(approveAccessRequest(db, admin, req.id, { ...sysadmin, confirmed: false })).rejects.toThrow("Confirm");
    expect(await resolveGoogleLogin(db, person("cora"))).toEqual({ kind: "waiting" });
  });
});

describe("administration", () => {
  it("is closed to demo administrators and to other roles", async () => {
    const [demo] = await db.select().from(schema.users).where(eq(schema.users.email, "admin@demo.minokawa.test"));
    expect(demo.role).toBe("system_admin");
    expect(canManageAccounts(demo)).toBe(false);
    const req = await request("dino");
    await expect(approveAccessRequest(db, demo, req.id, sysadmin)).rejects.toThrow("Only a System Administrator");
    await expect(declineAccessRequest(db, demo, req.id)).rejects.toThrow("Only a System Administrator");
    await expect(updateAccount(db, demo, admin.id, watcher(), true)).rejects.toThrow("Only a System Administrator");
    await expect(resetLoginCode(db, demo, admin.id)).rejects.toThrow("Only a System Administrator");
    await expect(updateAccount(db, admin, demo.id, watcher(), true)).rejects.toThrow("Demo accounts");
  });

  it("never removes the last administrator, and lets one appoint another", async () => {
    await expect(updateAccount(db, admin, admin.id, watcher(), true)).rejects.toThrow("last System Administrator");
    await expect(updateAccount(db, admin, admin.id, sysadmin, false)).rejects.toThrow("last System Administrator");
    const second = await approveAccessRequest(db, admin, (await request("ella")).id, sysadmin);
    await updateAccount(db, second, admin.id, watcher(), true);
    await expect(updateAccount(db, second, second.id, sysadmin, false)).rejects.toThrow("last System Administrator");
    // The first administrator still holds an old page, but the role is gone.
    await expect(updateAccount(db, admin, second.id, watcher(), true)).rejects.toThrow("no longer");
    await updateAccount(db, second, admin.id, sysadmin, true);
    await updateAccount(db, admin, second.id, sysadmin, false);
    expect(await resolveGoogleLogin(db, person("ella"))).toEqual({ kind: "inactive" });
  });
});

describe("login code", () => {
  it("matches the RFC 6238 test vectors", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    expect(totpCode(secret, totpStep(59_000))).toBe("287082");
    expect(totpCode(secret, totpStep(1111111109_000))).toBe("081804");
    expect(totpCode(secret, totpStep(20000000000_000))).toBe("353130");
  });

  it("stores the secret encrypted", () => {
    const secret = newTotpSecret();
    expect(encryptSecret(secret)).not.toContain(secret);
    expect(decryptSecret(encryptSecret(secret))).toBe(secret);
    expect(matchTotp(secret, totpCode(secret, totpStep() - 5))).toBeNull();
  });

  it("enrols once, refuses a reused code and survives a reset", async () => {
    const user = await approveAccessRequest(db, admin, (await request("fe")).id, watcher());
    const secret = newTotpSecret();
    const t = Date.now();
    await checkLoginCode(db, user.id, totpCode(secret, totpStep(t)), secret, t);
    await expect(checkLoginCode(db, user.id, totpCode(secret, totpStep(t)), undefined, t)).rejects.toThrow("already used");
    // A stolen set-up cookie cannot replace a code that exists.
    const other = newTotpSecret();
    await expect(checkLoginCode(db, user.id, totpCode(other, totpStep(t) + 1), other, t + 30_000)).rejects.toThrow("not right");
    await checkLoginCode(db, user.id, totpCode(secret, totpStep(t) + 2), undefined, t + 60_000);
    await resetLoginCode(db, admin, user.id);
    await expect(checkLoginCode(db, user.id, "123456", undefined, t + 90_000)).rejects.toThrow("Start again");
  });

  it("locks for 15 minutes after five wrong codes, even when they arrive together", async () => {
    const user = await approveAccessRequest(db, admin, (await request("gil")).id, watcher());
    const secret = newTotpSecret();
    const t = Date.now();
    await Promise.allSettled(Array.from({ length: 8 }, () => checkLoginCode(db, user.id, "abc", secret, t)));
    const at = (ms: number) => checkLoginCode(db, user.id, totpCode(secret, totpStep(t + ms)), secret, t + ms);
    await expect(at(0)).rejects.toThrow("Wait 15 minutes");
    await expect(at(14 * 60_000)).rejects.toThrow("Wait 15 minutes");
    await expect(at(16 * 60_000)).resolves.toMatchObject({ id: user.id });
  });
});

it("never accepts a half-finished login as a session", async () => {
  const half = await signToken("code", { uid: admin.id });
  expect(await verifyToken("session", half)).toBeNull();
  expect(await verifyToken("code", half)).toMatchObject({ uid: admin.id });
});
