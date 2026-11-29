import "server-only";
import type { DB } from "@/db";
import { schema } from "@/db";
import type { Module } from "@/db/schema";

export async function logAudit(
  db: DB,
  entry: {
    principalId?: string | null;
    electionId?: string | null;
    userId: string;
    module: Module;
    action: string;
    summary: string;
    entityType?: string;
    entityId?: string;
    details?: Record<string, unknown>;
  },
) {
  await db.insert(schema.auditLogs).values({
    principalId: entry.principalId ?? null,
    electionId: entry.electionId ?? null,
    userId: entry.userId,
    module: entry.module,
    action: entry.action,
    summary: entry.summary,
    entityType: entry.entityType,
    entityId: entry.entityId,
    details: entry.details,
  });
}
