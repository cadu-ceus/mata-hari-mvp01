import { asc } from "drizzle-orm";
import { Check, Minus } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { canManageAccounts, canSeeAccounts, isDemoUser, listAccessRequests } from "@/lib/accounts";
import { can, GLOBAL_ROLES, ROLE_LABELS, type Area } from "@/lib/roles";
import type { Role } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { timeAgo } from "@/lib/utils";
import { AccessRequests, ManageAccount } from "./account-forms";

export const metadata = { title: "Users and roles" };

const AREAS: { key: Area; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "machinery", label: "Machinery" },
  { key: "watchers", label: "Watchers" },
  { key: "poll", label: "Poll" },
  { key: "verifier", label: "Verifier" },
  { key: "audit", label: "Audit" },
  { key: "users", label: "Users" },
];

export default async function UsersPage({ params }: PageProps<"/w/[principalId]/[electionId]/users">) {
  const { principalId, electionId } = await params;
  const { user: viewer } = await requireWorkspace(principalId, electionId, "users");
  const db = await getDb();
  const manages = canManageAccounts(viewer);
  // Demo accounts see the demo people only: real names and addresses stay with real administrators.
  const seesAccounts = canSeeAccounts(viewer);
  const [allUsers, access, principals, requests] = await Promise.all([
    db.select().from(schema.users).orderBy(asc(schema.users.createdAt)),
    db.select().from(schema.userPrincipalAccess),
    db.select().from(schema.principals).orderBy(asc(schema.principals.code)),
    seesAccounts ? listAccessRequests(db) : [],
  ]);
  const users = seesAccounts
    ? [...allUsers.filter((u) => !isDemoUser(u)), ...allUsers.filter(isDemoUser)]
    : allUsers.filter(isDemoUser);
  const campaigns = principals.map((p) => ({ id: p.id, name: p.name }));
  const scope = { principalId, electionId };
  const name = (id: string) => principals.find((p) => p.id === id)?.name ?? "?";

  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Users and roles"
        description="Who can sign in, which principal environments they can enter and what each role is allowed to do."
      />
      {seesAccounts && (
        <AccessRequests
          scope={scope}
          campaigns={campaigns}
          canDecide={manages}
          requests={requests.map((r) => ({
            id: r.id,
            name: `${r.firstName} ${r.lastName}`,
            email: r.email,
            team: r.team,
            referredBy: r.referredBy,
            declined: r.status === "rejected",
            when: timeAgo(r.createdAt),
          }))}
        />
      )}
      <Card>
        <Table>
          <THead>
            <tr>
              <TH>Person</TH>
              <TH>Role</TH>
              <TH>Principal access</TH>
              <TH>Last sign-in</TH>
              {manages && <TH className="text-right">Account</TH>}
            </tr>
          </THead>
          <TBody>
            {users.map((u) => (
              <TR key={u.id}>
                <TD>
                  <div className="flex items-center gap-3">
                    <Avatar name={u.name} />
                    <div>
                      <div className="font-medium">{u.name}</div>
                      <div className="text-xs text-muted">{u.email}</div>
                    </div>
                  </div>
                </TD>
                <TD>
                  <div className="flex flex-wrap gap-1">
                    <Badge tone="brand">{ROLE_LABELS[u.role]}</Badge>
                    {!u.isActive && <Badge tone="bad">Login off</Badge>}
                  </div>
                </TD>
                <TD>
                  <div className="flex flex-wrap gap-1">
                    {GLOBAL_ROLES.includes(u.role) ? (
                      <Badge tone="warn">All principals</Badge>
                    ) : (
                      access
                        .filter((a) => a.userId === u.id)
                        .map((a) => <Badge key={a.principalId}>{name(a.principalId)}</Badge>)
                    )}
                  </div>
                </TD>
                <TD className="whitespace-nowrap text-muted">{timeAgo(u.lastSignInAt)}</TD>
                {manages && (
                  <TD className="text-right">
                    {isDemoUser(u) ? (
                      <Badge>Demo</Badge>
                    ) : (
                      <ManageAccount
                        scope={scope}
                        campaigns={campaigns}
                        account={{
                          id: u.id,
                          name: u.name,
                          role: u.role,
                          isActive: u.isActive,
                          hasCode: u.totpSecret !== null,
                          principalIds: access.filter((a) => a.userId === u.id).map((a) => a.principalId),
                        }}
                      />
                    )}
                  </TD>
                )}
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <CardTitle>Permission matrix</CardTitle>
            <CardDescription>V = view, M = manage records, A = approve. Enforced on the server for every page and action.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <THead>
              <tr>
                <TH>Role</TH>
                {AREAS.map((a) => (
                  <TH key={a.key} className="text-center">
                    {a.label}
                  </TH>
                ))}
              </tr>
            </THead>
            <TBody>
              {(Object.keys(ROLE_LABELS) as Role[]).map((role) => (
                <TR key={role}>
                  <TD className="whitespace-nowrap font-medium">{ROLE_LABELS[role]}</TD>
                  {AREAS.map((a) => {
                    const flags = [can(role, a.key, "view") && "V", can(role, a.key, "manage") && "M", can(role, a.key, "approve") && "A"].filter(Boolean);
                    return (
                      <TD key={a.key} className="text-center">
                        {flags.length ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-ok">
                            <Check className="h-3.5 w-3.5" />
                            {flags.join("")}
                          </span>
                        ) : (
                          <Minus className="mx-auto h-3.5 w-3.5 text-muted" />
                        )}
                      </TD>
                    );
                  })}
                </TR>
              ))}
            </TBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
