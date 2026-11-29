import { Download, FileSpreadsheet } from "lucide-react";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { loadWatchersModule } from "@/lib/watchers";
import { ACTIVE_APPOINTMENT } from "@/lib/watcher-logic";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Watcher reports" };

export default async function ReportsPage({ params }: PageProps<"/w/[principalId]/[electionId]/watchers/reports">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "watchers");
  const { clusters, watchers, appointments, exceptions, current } = await loadWatchersModule({ principalId, electionId });
  const base = workspacePath(principalId, electionId, "watchers");
  const active = watchers.filter((w) => w.status === "active");
  const live = appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status));
  const n = (s: string) => live.filter((a) => a.status === s).length;

  const reports = [
    {
      key: "precincts",
      title: "Precinct master list",
      description: "Official, version-controlled precinct reference. Same columns as the precinct import.",
      summary: current ? `${clusters.length} clustered precincts · ${current.publicationVersion}` : "No approved reference",
    },
    { key: "watchers", title: "Watcher master list", description: "Registered watcher records with registration, qualification and appointment status.", summary: `${watchers.length} records` },
    { key: "appointments", title: "Appointment matrix", description: "Watchers and their documented polling-place assignments.", summary: `${live.length} appointments in ${new Set(live.map((a) => a.clusterId)).size} polling places` },
    {
      key: "qualification",
      title: "Qualification report",
      description: "Status of each eligibility requirement for every active watcher.",
      summary: `${active.filter((w) => w.qualificationStatus === "qualified").length} qualified · ${active.filter((w) => w.qualificationStatus === "pending").length} pending · ${active.filter((w) => w.qualificationStatus === "not_qualified").length} not qualified`,
    },
    {
      key: "documentation",
      title: "Documentation report",
      description: "Signed, pending or incomplete appointment documents.",
      summary: `${n("confirmed")} confirmed · ${n("pending_review")} pending review · ${n("incomplete")} incomplete · ${n("assigned")} without a document`,
    },
    { key: "exceptions", title: "Exception report", description: "Conflicting or unresolved administrative records.", summary: `${exceptions.length} open exceptions` },
  ];

  return (
    <>
      <p className="mb-4 text-sm text-muted">Every export is recorded in the audit log with the user and time. Files are CSV (UTF-8) and open in Excel.</p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Card key={r.key} className="flex flex-col p-5">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-brand" />
              <h2 className="font-semibold">{r.title}</h2>
            </div>
            <p className="mt-1 flex-1 text-sm text-muted">{r.description}</p>
            <p className="mt-3 text-sm">{r.summary}</p>
            <a href={`${base}/export?report=${r.key}`} className={`${buttonVariants({ variant: "secondary", size: "sm" })} mt-4 self-start`}>
              <Download className="h-4 w-4" /> Download CSV
            </a>
          </Card>
        ))}
      </div>
    </>
  );
}
