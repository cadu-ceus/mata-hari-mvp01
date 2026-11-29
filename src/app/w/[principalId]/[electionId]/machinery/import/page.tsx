import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { getGeography, getLevels } from "@/lib/machinery";
import { Importer } from "./importer";

export const metadata = { title: "Bulk import" };

export default async function ImportPage({ params }: PageProps<"/w/[principalId]/[electionId]/machinery/import">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "machinery", "approve");
  const scope = { principalId, electionId };
  const db = await getDb();
  const [levels, geo, existing] = await Promise.all([
    getLevels(scope),
    getGeography(),
    db
      .select({
        id: schema.personnel.id,
        machineryId: schema.personnel.machineryId,
        nameKey: schema.personnel.nameKey,
        mobile: schema.personnel.mobile,
        levelId: schema.personnel.levelId,
        status: schema.personnel.status,
      })
      .from(schema.personnel)
      .where(and(eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId))),
  ]);
  const rank = new Map(levels.map((l) => [l.id, l.rank]));
  return (
    <Importer
      principalId={principalId}
      electionId={electionId}
      base={workspacePath(principalId, electionId)}
      levels={levels.map((l) => ({ id: l.id, title: l.title, rank: l.rank }))}
      barangays={geo.barangays.map((b) => ({ id: b.id, name: b.name, city: b.city }))}
      existing={existing
        .filter((e) => e.status !== "rejected")
        .map((e) => ({ machineryId: e.machineryId, nameKey: e.nameKey, mobile: e.mobile, rank: rank.get(e.levelId) ?? 99, active: e.status === "active" }))}
    />
  );
}
