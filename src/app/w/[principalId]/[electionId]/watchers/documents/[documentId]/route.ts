import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { logAudit } from "@/lib/audit";

/** Serves an uploaded appointment document to users with Watchers access. Every view is audited. */
export async function GET(_request: NextRequest, ctx: RouteContext<"/w/[principalId]/[electionId]/watchers/documents/[documentId]">) {
  const { principalId, electionId, documentId } = await ctx.params;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) return new NextResponse("Not found", { status: 404 });
  const db = await getDb();
  const [row] = await db
    .select({ doc: schema.documents, file: schema.documentFiles })
    .from(schema.documents)
    .innerJoin(schema.documentFiles, eq(schema.documentFiles.documentId, schema.documents.id))
    .where(
      and(
        eq(schema.documents.id, documentId),
        eq(schema.documents.principalId, principalId),
        eq(schema.documents.electionId, electionId),
        eq(schema.documents.module, "watchers"),
      ),
    )
    .limit(1);
  if (!row) return new NextResponse("Not found", { status: 404 });
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "watchers",
    action: "document.view",
    entityType: "document",
    entityId: row.doc.id,
    summary: `${user.name} opened ${row.doc.fileName}`,
  });
  const safeName = row.doc.fileName.replace(/[^\w.\- ]/g, "_");
  return new NextResponse(Buffer.from(row.file.base64, "base64"), {
    headers: {
      "Content-Type": row.file.contentType,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
