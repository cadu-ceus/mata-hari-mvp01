import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { AlertTriangle, ChevronRight, CheckCircle2, MapPin, Phone, Mail, ShieldCheck } from "lucide-react";
import { alias } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { getGeography, getLevels, getPeopleByIds, getPerson, getRosterSkeleton, visiblePersonnelIds } from "@/lib/machinery";
import { personOptions } from "@/lib/machinery-options";
import { can } from "@/lib/roles";
import { STATUS_META } from "@/lib/verifier";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PersonnelStatusBadge, VerificationBadge } from "@/components/status-badges";
import { formatDateTime, timeAgo } from "@/lib/utils";
import { PersonActions } from "./person-actions";

export const metadata = { title: "Personnel record" };

export default async function PersonPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/machinery/p/[personId]">) {
  const { principalId, electionId, personId } = await params;
  const sp = await searchParams;
  const { user } = await requireWorkspace(principalId, electionId, "machinery");
  const scope = { principalId, electionId };
  if (!/^[0-9a-f-]{36}$/i.test(personId)) notFound();
  const [visible, person] = await Promise.all([visiblePersonnelIds(user, scope), getPerson(scope, personId)]);
  if (visible && !visible.has(personId)) notFound();
  if (!person) notFound();

  const db = await getDb();
  const reviewer = alias(schema.users, "reviewer");
  // Everything below depends only on the person, so it is read in one parallel batch.
  const [levels, geo, skeleton, reports, verifications, history, duplicateOf, options] = await Promise.all([
    getLevels(scope),
    getGeography(),
    getRosterSkeleton(scope),
    db
      .select({ id: schema.personnel.id, fullName: schema.personnel.fullName, status: schema.personnel.status, levelId: schema.personnel.levelId })
      .from(schema.personnel)
      .where(and(eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId), eq(schema.personnel.superiorId, person.id))),
    db
      .select({ v: schema.verificationRequests, reviewer: reviewer.name, ref: schema.verificationReferences.version })
      .from(schema.verificationRequests)
      .leftJoin(reviewer, eq(reviewer.id, schema.verificationRequests.reviewedBy))
      .leftJoin(schema.verificationReferences, eq(schema.verificationReferences.id, schema.verificationRequests.referenceId))
      .where(and(eq(schema.verificationRequests.principalId, principalId), eq(schema.verificationRequests.subjectType, "personnel"), eq(schema.verificationRequests.subjectId, person.id)))
      .orderBy(desc(schema.verificationRequests.createdAt)),
    db
      .select({ log: schema.auditLogs, userName: schema.users.name })
      .from(schema.auditLogs)
      .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId))
      .where(and(eq(schema.auditLogs.principalId, principalId), eq(schema.auditLogs.entityId, person.id)))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(20),
    person.duplicateOfId ? getPerson(scope, person.duplicateOfId) : Promise.resolve(null),
    can(user.role, "machinery", "manage") ? personOptions(user, scope) : Promise.resolve(null),
  ]);
  const level = levels.find((l) => l.id === person.levelId);
  const brgy = person.barangayId ? geo.barangays.find((b) => b.id === person.barangayId) : null;

  // Reporting chain up to the top.
  const chainIds: string[] = [];
  let cur = person.superiorId;
  while (cur && chainIds.length < 10) {
    chainIds.unshift(cur);
    cur = skeleton.find((s) => s.id === cur)?.superiorId ?? null;
  }
  const chainPeople = await getPeopleByIds(scope, chainIds);
  const chain = chainIds.map((id) => chainPeople.find((p) => p.id === id)!).filter(Boolean);

  const base = workspacePath(principalId, electionId, "machinery");
  const levelTitle = (id: string) => levels.find((l) => l.id === id)?.title ?? "";

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        {sp.created && (
          <div className="flex items-center gap-2 rounded-lg border border-ok/30 bg-ok-soft px-4 py-3 text-sm text-ok">
            <CheckCircle2 className="h-4 w-4" /> Registered. The record is pending review until an administrator approves it.
          </div>
        )}
        {duplicateOf && person.status === "pending_review" && (
          <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Possible duplicate of{" "}
              <Link href={`${base}/p/${duplicateOf.id}`} className="font-medium underline">
                {duplicateOf.fullName} ({duplicateOf.machineryId})
              </Link>
              . Check before approving.
            </span>
          </div>
        )}
        <Card className="p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <Avatar name={person.fullName} className="h-14 w-14 text-base" />
            <div className="flex-1">
              <h2 className="text-xl font-semibold">{person.fullName}</h2>
              <div className="mt-0.5 font-mono text-xs text-muted">{person.machineryId}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Badge tone="brand">{level?.title}</Badge>
                <PersonnelStatusBadge status={person.status} />
                <VerificationBadge status={person.verificationStatus} />
                {person.consentRecorded && (
                  <Badge tone="ok">
                    <ShieldCheck className="h-3 w-3" /> Consent on file
                  </Badge>
                )}
              </div>
            </div>
          </div>
          <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="flex items-center gap-1.5 text-muted">
                <Phone className="h-3.5 w-3.5" /> Mobile
              </dt>
              <dd className="mt-0.5">{person.mobile ?? "—"}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-muted">
                <Mail className="h-3.5 w-3.5" /> Email
              </dt>
              <dd className="mt-0.5 break-all">{person.email ?? "—"}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-muted">
                <MapPin className="h-3.5 w-3.5" /> Locality
              </dt>
              <dd className="mt-0.5">
                {brgy ? `${brgy.name}, ${brgy.city}` : "Province-wide"}
                {person.zonePurok && <span className="block text-xs text-muted">{person.zonePurok}</span>}
              </dd>
            </div>
          </dl>
          {person.notes && <p className="mt-4 rounded-lg bg-surface-2 p-3 text-sm text-muted">{person.notes}</p>}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Reporting line</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-wrap items-center gap-1 text-sm">
              {chain.map((c) => (
                <li key={c.id} className="flex items-center gap-1">
                  <Link href={`${base}/p/${c.id}`} className="rounded-md px-2 py-1 hover:bg-surface-2">
                    {c.fullName}
                    <span className="block text-xs text-muted">{levelTitle(c.levelId)}</span>
                  </Link>
                  <ChevronRight className="h-4 w-4 text-muted" />
                </li>
              ))}
              <li className="rounded-md bg-brand-soft px-2 py-1 text-brand">
                {person.fullName}
                <span className="block text-xs">{level?.title}</span>
              </li>
            </ol>
            {reports.length > 0 && (
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between text-sm">
                  <span className="font-medium">Direct reports ({reports.length})</span>
                  <Link href={`${base}/roster?leader=${person.id}`} className="text-brand hover:underline">
                    View in roster
                  </Link>
                </div>
                <div className="flex flex-wrap gap-2">
                  {reports.slice(0, 24).map((r) => (
                    <Link key={r.id} href={`${base}/p/${r.id}`} className="rounded-full border border-border px-3 py-1 text-xs hover:border-brand">
                      {r.fullName}
                      {r.status !== "active" && <span className="ml-1 text-muted">({r.status.replace("_", " ")})</span>}
                    </Link>
                  ))}
                  {reports.length > 24 && <span className="px-2 py-1 text-xs text-muted">+{reports.length - 24} more</span>}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Verification history</CardTitle>
          </CardHeader>
          <CardContent>
            {verifications.length === 0 ? (
              <p className="text-sm text-muted">No verification requested yet.</p>
            ) : (
              <ul className="divide-y divide-border">
                {verifications.map(({ v, reviewer, ref }) => (
                  <li key={v.id} className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <VerificationBadge status={v.status} />
                      <span className="ml-2 text-muted">{v.purpose}</span>
                      <div className="mt-1 text-xs text-muted">
                        Reference {ref ?? "none"}
                        {v.requiresReview && ` · automated result: ${STATUS_META[v.automatedResult].label}`}
                        {reviewer && ` · reviewed by ${reviewer}`}
                      </div>
                      {v.reviewNote && <div className="mt-1 text-xs italic text-muted">“{v.reviewNote}”</div>}
                    </div>
                    <span className="text-xs text-muted">{formatDateTime(v.createdAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        {options && (
          <PersonActions
            principalId={principalId}
            electionId={electionId}
            person={{
              id: person.id,
              fullName: person.fullName,
              mobile: person.mobile,
              email: person.email,
              barangayId: person.barangayId,
              zonePurok: person.zonePurok,
              notes: person.notes,
              status: person.status,
              levelId: person.levelId,
              superiorId: person.superiorId,
            }}
            options={{
              ...options,
              superiors: options.superiors.filter((s) => s.id !== person.id),
            }}
            canApprove={can(user.role, "machinery", "approve")}
          />
        )}
        <Card>
          <CardHeader>
            <CardTitle>Record history</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="relative space-y-4 border-l border-border pl-5">
              {history.map(({ log, userName }) => (
                <li key={log.id} className="relative">
                  <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-brand" />
                  <div className="text-sm">{log.summary}</div>
                  <div className="text-xs text-muted">
                    {userName ?? "System"} · {timeAgo(log.createdAt)}
                  </div>
                </li>
              ))}
              <li className="relative">
                <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-muted" />
                <div className="text-sm">Record created</div>
                <div className="text-xs text-muted">{formatDateTime(person.createdAt)}</div>
              </li>
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
