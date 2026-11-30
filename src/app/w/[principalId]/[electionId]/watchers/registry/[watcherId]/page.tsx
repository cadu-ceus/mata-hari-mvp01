import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { AlertTriangle, CheckCircle2, FileText, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { STATUS_META } from "@/lib/verifier";
import { getWatcher, loadWatchersModule } from "@/lib/watchers";
import { AUTO_REQUIREMENT, DOCUMENT_CHECKLIST, EXCEPTION_META, unmetRequirements } from "@/lib/watcher-logic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PersonnelStatusBadge, VerificationBadge } from "@/components/status-badges";
import { AppointmentBadge, QualificationBadge, TrainingBadge } from "@/components/watcher-badges";
import { formatDateTime, timeAgo } from "@/lib/utils";
import { AppointmentPanel, QualificationForm, WatcherActions } from "./watcher-panels";

export const metadata = { title: "Watcher record" };

export default async function WatcherPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/watchers/registry/[watcherId]">) {
  const { principalId, electionId, watcherId } = await params;
  const sp = await searchParams;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  const scope = { principalId, electionId };
  if (!/^[0-9a-f-]{36}$/i.test(watcherId)) notFound();
  const [watcher, data] = await Promise.all([getWatcher(scope, watcherId), loadWatchersModule(scope)]);
  if (!watcher) notFound();

  const db = await getDb();
  const { rules, clusters, appointments, exceptions, geo } = data;
  const brgy = watcher.barangayId ? geo.barangays.find((b) => b.id === watcher.barangayId) : null;
  const mine = appointments.filter((a) => a.watcherId === watcher.id);
  const current = mine.find((a) => a.status !== "revoked") ?? null;
  const past = mine.filter((a) => a.status === "revoked");
  const clusterById = new Map(clusters.map((c) => [c.id, c]));
  const currentCluster = current?.clusterId ? clusterById.get(current.clusterId) : undefined;
  const myExceptions = exceptions.filter((e) => e.watcherIds.includes(watcher.id));
  const unmet = unmetRequirements(watcher, rules.requirements, rules.requireVerifiedRegistration);
  const duplicateOf = watcher.duplicateOfId ? data.watchers.find((w) => w.id === watcher.duplicateOfId) : null;

  const reviewer = alias(schema.users, "reviewer");
  const entityIds = [watcher.id, ...mine.map((a) => a.id)];
  const [[document], verifications, history] = await Promise.all([
    current?.documentId
      ? db
          .select({ doc: schema.documents, uploader: schema.users.name, size: schema.documentFiles.sizeBytes })
          .from(schema.documents)
          .leftJoin(schema.users, eq(schema.users.id, schema.documents.uploadedBy))
          .leftJoin(schema.documentFiles, eq(schema.documentFiles.documentId, schema.documents.id))
          .where(and(eq(schema.documents.id, current.documentId), eq(schema.documents.principalId, principalId)))
          .limit(1)
      : Promise.resolve([]),
    db
      .select({ v: schema.verificationRequests, reviewer: reviewer.name, ref: schema.verificationReferences.version })
      .from(schema.verificationRequests)
      .leftJoin(reviewer, eq(reviewer.id, schema.verificationRequests.reviewedBy))
      .leftJoin(schema.verificationReferences, eq(schema.verificationReferences.id, schema.verificationRequests.referenceId))
      .where(and(eq(schema.verificationRequests.principalId, principalId), eq(schema.verificationRequests.subjectType, "watcher"), eq(schema.verificationRequests.subjectId, watcher.id)))
      .orderBy(desc(schema.verificationRequests.createdAt)),
    db
      .select({ log: schema.auditLogs, userName: schema.users.name })
      .from(schema.auditLogs)
      .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId))
      .where(and(eq(schema.auditLogs.principalId, principalId), inArray(schema.auditLogs.entityId, entityIds)))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(25),
  ]);

  const base = workspacePath(principalId, electionId, "watchers");
  const manage = can(user.role, "watchers", "manage");
  const approve = can(user.role, "watchers", "approve");
  const live = appointments.filter((a) => a.status !== "revoked");
  const options = clusters.map((c) => {
    const here = live.filter((a) => a.clusterId === c.id);
    return {
      id: c.id,
      label: c.label,
      group: `${c.city}`,
      watchers: here.filter((a) => a.capacity === "watcher").length,
      substitutes: here.filter((a) => a.capacity === "substitute").length,
      sameCity: c.cityId === brgy?.cityId,
    };
  });

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        {sp.created && watcher.status === "pending_review" && (
          <div className="flex items-center gap-2 rounded-lg border border-ok/30 bg-ok-soft px-4 py-3 text-sm text-ok">
            <CheckCircle2 className="h-4 w-4" /> Registered. The watcher is pending review until an administrator approves the registration.
          </div>
        )}
        {duplicateOf && watcher.status === "pending_review" && (
          <div className="flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Possible duplicate of{" "}
              <Link href={`${base}/registry/${duplicateOf.id}`} className="font-medium underline">
                {duplicateOf.fullName} ({duplicateOf.watcherId})
              </Link>
              . Check before approving.
            </span>
          </div>
        )}
        {myExceptions.length > 0 && (
          <div className="rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
            <p className="flex items-center gap-2 font-medium">
              <AlertTriangle className="h-4 w-4" /> {myExceptions.length} open exception{myExceptions.length === 1 ? "" : "s"}
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-6">
              {myExceptions.map((e) => (
                <li key={e.key}>
                  <b>{EXCEPTION_META[e.type].label}:</b> {e.title.replace(`${watcher.fullName}: `, "")}
                </li>
              ))}
            </ul>
          </div>
        )}

        <Card className="p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <Avatar name={watcher.fullName} className="h-14 w-14 text-base" />
            <div className="flex-1">
              <h2 className="text-xl font-semibold">{watcher.fullName}</h2>
              <div className="mt-0.5 font-mono text-xs text-muted">{watcher.watcherId}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <PersonnelStatusBadge status={watcher.status} />
                <VerificationBadge status={watcher.verificationStatus} />
                <QualificationBadge status={watcher.qualificationStatus} />
                {current && <AppointmentBadge status={current.status} />}
                {watcher.consentRecorded && (
                  <Badge tone="ok">
                    <ShieldCheck className="h-3 w-3" /> Consent on file
                  </Badge>
                )}
              </div>
            </div>
          </div>
          <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="flex items-center gap-1.5 text-muted">
                <Phone className="h-3.5 w-3.5" /> Mobile
              </dt>
              <dd className="mt-0.5">{watcher.mobile ?? "—"}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-muted">
                <Mail className="h-3.5 w-3.5" /> Email
              </dt>
              <dd className="mt-0.5 break-all">{watcher.email ?? "—"}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-muted">
                <MapPin className="h-3.5 w-3.5" /> Registered in
              </dt>
              <dd className="mt-0.5">{brgy ? `${brgy.name}, ${brgy.city}` : "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">Appointing entity</dt>
              <dd className="mt-0.5">{watcher.appointingEntity}</dd>
            </div>
            <div>
              <dt className="text-muted">Training</dt>
              <dd className="mt-1">
                <TrainingBadge status={watcher.trainingStatus} />
                {rules.requireTraining && <span className="ml-2 text-xs text-muted">required for this election</span>}
              </dd>
            </div>
          </dl>
          {watcher.notes && <p className="mt-4 rounded-lg bg-surface-2 p-3 text-sm text-muted">{watcher.notes}</p>}
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Appointment</CardTitle>
              <CardDescription>Official polling place, clustered precinct and signed appointment document.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {current ? (
              <div className="rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{currentCluster ? `${currentCluster.votingCenter}, ${currentCluster.pollingPlace}` : `Cluster ${current.clusterCode}`}</span>
                  <AppointmentBadge status={current.status} />
                  <Badge tone="neutral">{current.capacity === "substitute" ? "Substitute" : "Watcher"}</Badge>
                </div>
                <div className="mt-1 text-sm text-muted">
                  {currentCluster ? (
                    <>
                      Clustered precinct <span className="font-mono">{currentCluster.clusterCode}</span> · established precincts {currentCluster.establishedPrecincts.join(", ")} ·{" "}
                      {currentCluster.barangay}, {currentCluster.city}
                    </>
                  ) : (
                    <span className="text-bad">This clustered precinct is not in the current Project of Precincts. Revoke and re-assign.</span>
                  )}
                </div>
                {document && (
                  <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-surface-2 p-3 text-sm">
                    <FileText className="h-4 w-4 text-brand" />
                    <a href={`${base}/documents/${document.doc.id}`} target="_blank" rel="noreferrer" className="font-medium text-brand hover:underline">
                      {document.doc.fileName}
                    </a>
                    <span className="text-xs text-muted">
                      {document.size ? `${Math.round(document.size / 1024)} KB · ` : ""}uploaded by {document.uploader ?? "—"} {timeAgo(document.doc.createdAt)}
                    </span>
                  </div>
                )}
                {(current.documentId || current.status === "incomplete") && (
                  <ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2">
                    {DOCUMENT_CHECKLIST.map((i) => (
                      <li key={i.key} className={current.documentChecklist[i.key] ? "text-ok" : "text-warn"}>
                        {current.documentChecklist[i.key] ? "✓" : "✗"} {i.label}
                      </li>
                    ))}
                  </ul>
                )}
                {current.reviewNote && <p className="mt-3 text-sm italic text-muted">“{current.reviewNote}”</p>}
                {current.confirmedAt && <p className="mt-2 text-xs text-muted">Confirmed {formatDateTime(current.confirmedAt)}</p>}
              </div>
            ) : (
              <p className="text-sm text-muted">Not appointed to a polling place.</p>
            )}
            {manage && (
              <AppointmentPanel
                principalId={principalId}
                electionId={electionId}
                watcher={{ id: watcher.id, status: watcher.status, fullName: watcher.fullName }}
                appointment={current ? { id: current.id, status: current.status } : null}
                options={options}
                limits={{ watchers: rules.watchersPerPollingPlace, substitutes: rules.substitutesPerPollingPlace }}
              />
            )}
            {past.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Revoked</p>
                <ul className="space-y-1 text-sm text-muted">
                  {past.map((a) => (
                    <li key={a.id}>
                      Cluster {a.clusterCode} · {a.reviewNote}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Qualification review</CardTitle>
              <CardDescription>{rules.legalReference}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {approve ? (
              <QualificationForm
                principalId={principalId}
                electionId={electionId}
                watcherId={watcher.id}
                requirements={rules.requirements}
                values={watcher.qualification}
                verified={watcher.verificationStatus === "verified"}
                requireVerified={rules.requireVerifiedRegistration}
                status={watcher.qualificationStatus}
                note={watcher.qualificationNote}
              />
            ) : (
              <ul className="space-y-1 text-sm">
                {rules.requirements.map((r) => {
                  const ok = r.key === AUTO_REQUIREMENT ? watcher.verificationStatus === "verified" : watcher.qualification[r.key];
                  return (
                    <li key={r.key} className={ok ? "text-ok" : "text-muted"}>
                      {ok ? "✓" : "○"} {r.label}
                    </li>
                  );
                })}
              </ul>
            )}
            {unmet.length > 0 && watcher.qualificationStatus !== "not_qualified" && (
              <p className="mt-3 text-xs text-muted">{unmet.length} required item{unmet.length === 1 ? "" : "s"} still unmet.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Registration verification</CardTitle>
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
        {manage && (
          <WatcherActions
            principalId={principalId}
            electionId={electionId}
            watcher={{
              id: watcher.id,
              fullName: watcher.fullName,
              mobile: watcher.mobile,
              email: watcher.email,
              barangayId: watcher.barangayId,
              appointingEntity: watcher.appointingEntity,
              notes: watcher.notes,
              status: watcher.status,
              trainingStatus: watcher.trainingStatus,
            }}
            barangays={geo.barangays.map((b) => ({ id: b.id, name: b.name, city: b.city }))}
            canApprove={approve}
          />
        )}
        <Card>
          <CardHeader>
            <CardTitle>Registration and modification history</CardTitle>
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
                <div className="text-xs text-muted">{formatDateTime(watcher.createdAt)}</div>
              </li>
            </ol>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
