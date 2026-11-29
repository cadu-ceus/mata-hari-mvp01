import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { CheckCircle2 } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { loadWatchersModule } from "@/lib/watchers";
import { EXCEPTION_META, unmetRequirements } from "@/lib/watcher-logic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { QualificationBadge } from "@/components/watcher-badges";
import { ConfirmCard, RegistrationList } from "./review-panels";

export const metadata = { title: "Watcher review" };

export default async function ReviewPage({ params }: PageProps<"/w/[principalId]/[electionId]/watchers/review">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  if (!can(user.role, "watchers", "approve")) notFound();
  const { watchers, appointments, clusters, exceptions, geo, rules } = await loadWatchersModule({ principalId, electionId });
  const base = workspacePath(principalId, electionId, "watchers");
  const byId = new Map(watchers.map((w) => [w.id, w]));
  const clusterById = new Map(clusters.map((c) => [c.id, c]));
  const brgy = new Map(geo.barangays.map((b) => [b.id, b]));

  const toConfirm = appointments.filter((a) => a.status === "pending_review");
  const db = await getDb();
  const docIds = toConfirm.map((a) => a.documentId).filter((x): x is string => !!x);
  const docs = docIds.length
    ? await db
        .select({ id: schema.documents.id, fileName: schema.documents.fileName })
        .from(schema.documents)
        .where(and(eq(schema.documents.principalId, principalId), inArray(schema.documents.id, docIds)))
    : [];
  const docName = new Map(docs.map((d) => [d.id, d.fileName]));

  const registrations = watchers.filter((w) => w.status === "pending_review");
  const appointedPending = watchers.filter(
    (w) => w.status === "active" && w.qualificationStatus === "pending" && appointments.some((a) => a.watcherId === w.id && a.status !== "revoked"),
  );

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-lg font-semibold">Appointment confirmations ({toConfirm.length})</h2>
        <p className="mb-3 text-sm text-muted">Human authorisation: confirm the appointment and its signed document, or return it as incomplete.</p>
        {toConfirm.length === 0 ? (
          <Card className="flex items-center gap-3 p-6 text-sm text-muted">
            <CheckCircle2 className="h-5 w-5 text-ok" /> No appointments waiting for confirmation.
          </Card>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {toConfirm.map((a) => {
              const w = byId.get(a.watcherId)!;
              const c = a.clusterId ? clusterById.get(a.clusterId) : undefined;
              return (
                <ConfirmCard
                  key={a.id}
                  principalId={principalId}
                  electionId={electionId}
                  base={base}
                  appointment={{ id: a.id, capacity: a.capacity, checklist: a.documentChecklist }}
                  watcher={{
                    id: w.id,
                    fullName: w.fullName,
                    watcherId: w.watcherId,
                    verificationStatus: w.verificationStatus,
                    qualificationStatus: w.qualificationStatus,
                    unmet: unmetRequirements(w, rules.requirements, rules.requireVerifiedRegistration).map((r) => r.label),
                  }}
                  place={c ? `${c.clusterCode} · ${c.votingCenter}, ${c.pollingPlace} · ${c.barangay}, ${c.city}` : `Cluster ${a.clusterCode} (not in current reference)`}
                  document={a.documentId ? { id: a.documentId, fileName: docName.get(a.documentId) ?? "document" } : null}
                  issues={exceptions
                    .filter((e) => e.appointmentIds.includes(a.id) && e.type !== "document")
                    .map((e) => `${EXCEPTION_META[e.type].label}: ${e.title.replace(`${w.fullName}: `, "")}`)}
                />
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="text-lg font-semibold">New registrations ({registrations.length})</h2>
        <p className="mb-3 text-sm text-muted">Approve registrations before qualification review and appointment.</p>
        <RegistrationList
          principalId={principalId}
          electionId={electionId}
          base={base}
          rows={registrations.map((w) => {
            const b = w.barangayId ? brgy.get(w.barangayId) : undefined;
            return {
              id: w.id,
              fullName: w.fullName,
              watcherId: w.watcherId,
              locality: b ? `${b.name}, ${b.city}` : "—",
              duplicateOf: w.duplicateOfId ? (byId.get(w.duplicateOfId)?.watcherId ?? "another record") : null,
              consent: w.consentRecorded,
              verificationStatus: w.verificationStatus,
              createdAt: w.createdAt.toISOString(),
            };
          })}
        />
      </section>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Qualification reviews pending for appointees ({appointedPending.length})</CardTitle>
            <CardDescription>Open each record to document the election-specific requirements.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {appointedPending.length === 0 ? (
            <p className="text-sm text-muted">Every appointee has a qualification decision.</p>
          ) : (
            <ul className="divide-y divide-border">
              {appointedPending.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <Link href={`${base}/registry/${w.id}`} className="font-medium hover:text-brand">
                    {w.fullName} <span className="font-mono text-xs text-muted">{w.watcherId}</span>
                  </Link>
                  <QualificationBadge status={w.qualificationStatus} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
