import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Verification references" };

export default async function ReferencesPage({ params }: PageProps<"/w/[principalId]/[electionId]/verifier/references">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "verifier");
  const db = await getDb();
  const refs = await db.select().from(schema.verificationReferences).orderBy(desc(schema.verificationReferences.publishedAt));
  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-muted">
        Source registry: provenance, version and lawful basis of every reference The Verifier can use. Reference records themselves are restricted and
        never shown or exported.
      </p>
      {refs.map((r) => (
        <Card key={r.id} className="p-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{r.name}</span>
            <Badge tone="brand">{r.version}</Badge>
            {r.isCurrent && <Badge tone="ok">Current</Badge>}
            {r.isSimulated && <Badge tone="warn">Simulated</Badge>}
          </div>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Published</dt>
              <dd>{formatDate(r.publishedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-muted">Coverage</dt>
              <dd>{r.coverage}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs uppercase tracking-wide text-muted">Source</dt>
              <dd>{r.source}</dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs uppercase tracking-wide text-muted">Lawful basis and authorised purpose</dt>
              <dd>{r.lawfulBasis}</dd>
            </div>
          </dl>
        </Card>
      ))}
    </div>
  );
}
