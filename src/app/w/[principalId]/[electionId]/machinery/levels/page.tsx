import { and, count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { getLevels } from "@/lib/machinery";
import { LevelEditor } from "./level-editor";

export const metadata = { title: "Hierarchy levels" };

export default async function LevelsPage({ params }: PageProps<"/w/[principalId]/[electionId]/machinery/levels">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "machinery", "approve");
  const db = await getDb();
  const levels = await getLevels({ principalId, electionId });
  const counts = await db
    .select({ levelId: schema.personnel.levelId, n: count() })
    .from(schema.personnel)
    .where(and(eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId)))
    .groupBy(schema.personnel.levelId);
  return (
    <LevelEditor
      principalId={principalId}
      electionId={electionId}
      levels={levels.map((l) => ({ id: l.id, title: l.title, rank: l.rank, isLeadership: l.isLeadership, people: counts.find((c) => c.levelId === l.id)?.n ?? 0 }))}
    />
  );
}
