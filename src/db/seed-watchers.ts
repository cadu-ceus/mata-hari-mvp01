import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { nameKey } from "../lib/names";
import { DEFAULT_LEGAL_REFERENCE, DEFAULT_REQUIREMENTS, DOCUMENT_CHECKLIST } from "../lib/watcher-logic";
import { FIRST, LAST, rng } from "./seed-machinery";
import { samplePdf } from "./sample-pdf";

/** Any Postgres driver: postgres.js at build time, node-postgres at runtime, PGlite in demo mode. */
type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Fictional Watchers data: a SIMULATED Project of Precincts (codes, voting
 * centers and voter counts are made up), a watcher registry with random
 * names, and appointments in every state so the workflow can be explored.
 */

const CENTER_KINDS = ["Elementary School", "National High School", "Covered Court"];
const ROOMS = ["Room 1", "Room 2", "Room 3", "Room 4", "Room 5", "Room 6", "Room 7", "Room 8", "Hall A", "Hall B"];

type PlanGeo = { code: string; province: string; seed: number; coverage: number; requireTraining: boolean };

const PLANS: PlanGeo[] = [
  { code: "PRN-A", province: "Laguna", seed: 21, coverage: 0.93, requireTraining: true },
  { code: "PRN-B", province: "Cebu", seed: 23, coverage: 0.7, requireTraining: false },
];

const ALL_CHECKED = Object.fromEntries(DOCUMENT_CHECKLIST.map((i) => [i.key, true]));
const QUAL_ALL = Object.fromEntries(DEFAULT_REQUIREMENTS.filter((r) => r.key !== "registered_voter").map((r) => [r.key, true]));

export async function seedWatchers(db: DB) {
  const existing = await db.select({ id: schema.precinctVersions.id }).from(schema.precinctVersions).limit(1);
  if (existing.length > 0) return false;

  const principals = await db.select().from(schema.principals);
  const elections = await db.select().from(schema.elections);
  const users = await db.select().from(schema.users);
  const geo = await db.select().from(schema.geographicUnits);
  const userByHandle = (h: string) => users.find((u) => u.email.startsWith(`${h}@`));
  const [reference] = await db.select().from(schema.verificationReferences).where(eq(schema.verificationReferences.isCurrent, true)).limit(1);
  const watcherAdmin = userByHandle("watchers")?.id;
  const verifierUser = userByHandle("verifier")?.id;
  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 86_400_000);

  // Names already in the simulated voter reference, so watcher names stay unambiguous.
  const takenKeys = new Set(
    reference
      ? (await db.select({ k: schema.voterReferenceRecords.nameKey }).from(schema.voterReferenceRecords).where(eq(schema.voterReferenceRecords.referenceId, reference.id))).map((r) => r.k)
      : [],
  );

  for (const plan of PLANS) {
    const principal = principals.find((p) => p.code === plan.code);
    const election = principal && elections.find((e) => e.principalId === principal.id && e.status === "active");
    const province = geo.find((g) => g.level === "province" && g.name === plan.province);
    if (!principal || !election || !province) continue;
    const scope = { principalId: principal.id, electionId: election.id };
    const rand = rng(plan.seed);
    const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
    const letter = plan.code.slice(-1);
    const cities = geo.filter((g) => g.parentId === province.id);

    await db.insert(schema.watcherRules).values({
      ...scope,
      watchersPerPollingPlace: 1,
      substitutesPerPollingPlace: 1,
      requireVerifiedRegistration: true,
      requireTraining: plan.requireTraining,
      requirements: DEFAULT_REQUIREMENTS,
      legalReference: DEFAULT_LEGAL_REFERENCE,
      updatedBy: watcherAdmin,
    });

    /* --------------------------- Precinct master -------------------------- */
    type Center = typeof schema.votingCenters.$inferInsert;
    type Cluster = typeof schema.clusteredPrecincts.$inferInsert;
    const centers: Center[] = [];
    const clusters: Cluster[] = [];
    const [v1] = await db
      .insert(schema.precinctVersions)
      .values({
        ...scope,
        label: `${plan.province} Project of Precincts v1`,
        source: "Simulated from the structure of the COMELEC 2026 Project of Precincts. Not official data.",
        publicationVersion: "SIM-2026.1",
        referenceDate: "2026-10-15",
        fileName: `pop_${plan.province.toLowerCase()}_v1.csv`,
        status: "approved",
        isCurrent: true,
        importedBy: watcherAdmin,
        approvedBy: userByHandle("admin")?.id,
        approvedAt: daysAgo(20),
        createdAt: daysAgo(21),
      })
      .returning();

    for (const city of cities) {
      const prefix = city.name.replace(/^City of /, "").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();
      let clusterNo = 0;
      let precinctNo = 0;
      for (const b of geo.filter((g) => g.parentId === city.id)) {
        const nCenters = 2 + Math.floor(rand() * 2);
        for (let c = 0; c < nCenters; c++) {
          const center: Center = {
            id: crypto.randomUUID(),
            versionId: v1.id,
            ...scope,
            code: `VC-${prefix}-${String(centers.length + 1).padStart(3, "0")}`,
            name: `${b.name} ${CENTER_KINDS[c % CENTER_KINDS.length]}`,
            address: `Brgy. ${b.name}, ${city.name}, ${plan.province}`,
            barangayId: b.id,
            district: plan.code === "PRN-A" ? "Lone district (demo)" : "3rd District",
          };
          centers.push(center);
          const nClusters = 3 + Math.floor(rand() * 5);
          for (let k = 0; k < nClusters; k++) {
            clusterNo++;
            const members = 2 + Math.floor(rand() * 3);
            const established = Array.from({ length: members }, () => {
              precinctNo++;
              return `${String(precinctNo).padStart(4, "0")}${rand() < 0.2 ? "B" : "A"}`;
            });
            clusters.push({
              id: crypto.randomUUID(),
              versionId: v1.id,
              ...scope,
              votingCenterId: center.id!,
              clusterCode: `${prefix}-${String(clusterNo).padStart(4, "0")}`,
              pollingPlace: ROOMS[k % ROOMS.length],
              registeredVoters: 380 + Math.floor(rand() * 620),
              establishedPrecincts: established,
              lastVerifiedAt: daysAgo(20),
            });
          }
        }
      }
    }
    await db.insert(schema.votingCenters).values(centers);
    for (let i = 0; i < clusters.length; i += 200) await db.insert(schema.clusteredPrecincts).values(clusters.slice(i, i + 200));
    const sum = (rows: Cluster[]) => rows.reduce((s, c) => s + (c.registeredVoters ?? 0), 0);
    await db
      .update(schema.precinctVersions)
      .set({
        votingCenterCount: centers.length,
        clusterCount: clusters.length,
        precinctCount: clusters.reduce((s, c) => s + c.establishedPrecincts.length, 0),
        registeredVoters: sum(clusters),
      })
      .where(eq(schema.precinctVersions.id, v1.id));

    /* ------------------------------ Watchers ----------------------------- */
    type W = typeof schema.watchers.$inferInsert;
    type A = typeof schema.watcherAppointments.$inferInsert;
    const watchers: W[] = [];
    const appointments: A[] = [];
    const used = new Set<string>();
    const newName = () => {
      for (;;) {
        const n = `${pick(FIRST)} ${pick(LAST)}`;
        const k = nameKey(n);
        if (!used.has(k) && !takenKeys.has(k)) {
          used.add(k);
          return n;
        }
      }
    };
    const barangayOfCluster = new Map(clusters.map((c) => [c.id!, centers.find((v) => v.id === c.votingCenterId)!.barangayId!]));
    const addWatcher = (barangayId: string, extra: Partial<W> = {}) => {
      const fullName = extra.fullName ?? newName();
      const w: W = {
        id: crypto.randomUUID(),
        ...scope,
        watcherId: `WCH-${letter}-${String(watchers.length + 1).padStart(5, "0")}`,
        fullName,
        nameKey: nameKey(fullName),
        mobile: `+639${Math.floor(100000000 + rand() * 899999999)}`,
        appointingEntity: `${principal.name} (${principal.description?.replace(/ \(fictional campaign\)/, "")})`,
        barangayId,
        status: "active",
        verificationStatus: "verified",
        verificationDate: daysAgo(5 + rand() * 10),
        qualificationStatus: "qualified",
        qualification: QUAL_ALL,
        qualifiedBy: watcherAdmin,
        qualifiedAt: daysAgo(4 + rand() * 6),
        trainingStatus: plan.requireTraining ? "completed" : "not_required",
        consentRecorded: true,
        createdBy: watcherAdmin,
        reviewedBy: watcherAdmin,
        reviewedAt: daysAgo(10 + rand() * 5),
        createdAt: daysAgo(15 + rand() * 10),
        ...extra,
      };
      watchers.push(w);
      return w;
    };
    const appoint = (w: W, cluster: Cluster, status: schema.AppointmentStatus, extra: Partial<A> = {}) => {
      const a: A = {
        id: crypto.randomUUID(),
        ...scope,
        watcherId: w.id!,
        clusterId: cluster.id,
        clusterCode: cluster.clusterCode,
        capacity: "watcher",
        status,
        documentChecklist: status === "confirmed" || status === "pending_review" ? ALL_CHECKED : {},
        confirmedBy: status === "confirmed" ? watcherAdmin : null,
        confirmedAt: status === "confirmed" ? daysAgo(1 + rand() * 4) : null,
        createdBy: watcherAdmin,
        createdAt: daysAgo(6 + rand() * 4),
        updatedAt: daysAgo(rand() * 3),
        ...extra,
      };
      appointments.push(a);
      return a;
    };

    for (const cluster of clusters) {
      if (rand() > plan.coverage) continue;
      const roll = rand();
      const status: schema.AppointmentStatus = roll < 0.84 ? "confirmed" : roll < 0.92 ? "pending_review" : roll < 0.96 ? "incomplete" : "assigned";
      const w = addWatcher(
        barangayOfCluster.get(cluster.id!)!,
        status === "confirmed"
          ? {}
          : status === "pending_review"
            ? { qualificationStatus: rand() < 0.6 ? "qualified" : "pending", qualifiedAt: null }
            : { qualificationStatus: "pending", qualification: { good_reputation: true }, qualifiedBy: null, qualifiedAt: null, trainingStatus: plan.requireTraining ? "scheduled" : "not_required" },
      );
      if (w.qualificationStatus !== "qualified") {
        w.qualification = { good_reputation: true, literate: true };
        w.qualifiedBy = null;
      }
      appoint(w, cluster, status, status === "incomplete" ? { documentChecklist: { signed_watcher: true, polling_place: true }, reviewNote: "Appointing official's signature is missing." } : {});
      if (rand() < 0.08) {
        const sub = addWatcher(barangayOfCluster.get(cluster.id!)!);
        appoint(sub, cluster, "confirmed", { capacity: "substitute" });
      }
    }
    // Registered but not yet appointed, plus new registrations awaiting review.
    const someBarangay = () => barangayOfCluster.get(pick(clusters).id!)!;
    for (let i = 0; i < Math.round(watchers.length * 0.06); i++) addWatcher(someBarangay(), { qualificationStatus: rand() < 0.5 ? "qualified" : "pending" });
    for (let i = 0; i < Math.round(watchers.length * 0.04); i++) {
      addWatcher(someBarangay(), {
        status: "pending_review",
        verificationStatus: "pending",
        verificationDate: null,
        qualificationStatus: "pending",
        qualification: {},
        qualifiedBy: null,
        qualifiedAt: null,
        trainingStatus: plan.requireTraining ? "not_started" : "not_required",
        reviewedBy: null,
        reviewedAt: null,
        createdAt: daysAgo(rand()),
      });
    }

    // Deliberate exceptions for Principal A so the conflict report has content.
    const verifiedToReview: string[] = [];
    if (plan.code === "PRN-A") {
      const confirmed = appointments.filter((a) => a.status === "confirmed" && a.capacity === "watcher");
      // 1. Double booking: a confirmed watcher also assigned to another polling place.
      const free = clusters.filter((c) => !appointments.some((a) => a.clusterId === c.id));
      const dbl = watchers.find((w) => w.id === confirmed[3]?.watcherId);
      if (dbl && free[0]) appoint(dbl, free[0], "assigned", { createdAt: daysAgo(1), updatedAt: daysAgo(1) });
      // 2. Representation limit: a second principal watcher in a covered polling place.
      const crowded = clusters.find((c) => c.id === confirmed[10]?.clusterId);
      if (crowded) appoint(addWatcher(barangayOfCluster.get(crowded.id!)!), crowded, "pending_review", { createdAt: daysAgo(1) });
      // 3. Confirmed appointee whose registration still needs a Verification Officer.
      const unclear = watchers.find((w) => w.id === confirmed[17]?.watcherId);
      if (unclear) {
        unclear.verificationStatus = "manual_review";
        verifiedToReview.push(unclear.id!);
      }
      // 4. Possible duplicate registrations awaiting review.
      for (const original of watchers.filter((w) => w.status === "active").slice(5, 7)) {
        addWatcher(original.barangayId!, {
          fullName: original.fullName,
          nameKey: original.nameKey,
          status: "pending_review",
          verificationStatus: "pending",
          verificationDate: null,
          qualificationStatus: "pending",
          qualification: {},
          qualifiedBy: null,
          qualifiedAt: null,
          duplicateOfId: original.id,
          notes: "Possible duplicate flagged at registration.",
          reviewedBy: null,
          reviewedAt: null,
          createdAt: daysAgo(0.2),
        });
      }
      // 5. Training still scheduled for one confirmed appointee.
      const untrained = watchers.find((w) => w.id === confirmed[25]?.watcherId);
      if (untrained) untrained.trainingStatus = "scheduled";
    }

    for (let i = 0; i < watchers.length; i += 200) await db.insert(schema.watchers).values(watchers.slice(i, i + 200));

    /* ------------------------ Documents and approvals ---------------------- */
    const clusterById = new Map(clusters.map((c) => [c.id!, c]));
    const centerById = new Map(centers.map((c) => [c.id!, c]));
    const docs: (typeof schema.documents.$inferInsert)[] = [];
    const files: (typeof schema.documentFiles.$inferInsert)[] = [];
    const approvals: (typeof schema.approvalRequests.$inferInsert)[] = [];
    for (const a of appointments) {
      if (a.status === "assigned") continue;
      const w = watchers.find((x) => x.id === a.watcherId)!;
      const c = clusterById.get(a.clusterId!)!;
      const vc = centerById.get(c.votingCenterId)!;
      const docId = crypto.randomUUID();
      a.documentId = docId;
      docs.push({
        id: docId,
        ...scope,
        module: "watchers",
        entityType: "watcher_appointment",
        entityId: a.id,
        fileName: `appointment_${w.watcherId}.pdf`,
        storagePath: `db://document_files/${docId}`,
        status: a.status === "confirmed" ? "approved" : a.status === "incomplete" ? "rejected" : "pending",
        uploadedBy: watcherAdmin,
        createdAt: a.updatedAt as Date,
      });
      const base64 = samplePdf(
        "Appointment of Election Watcher (SAMPLE)",
        [
          `Election: ${election.name} (${election.contest})`,
          `Appointing entity: ${w.appointingEntity}`,
          `Watcher: ${w.fullName}  [${w.watcherId}]`,
          `Capacity: ${a.capacity === "substitute" ? "Substitute watcher" : "Watcher"}`,
          `Polling place: ${vc.name}, ${c.pollingPlace}`,
          `Clustered precinct: ${c.clusterCode}  (established precincts ${c.establishedPrecincts.join(", ")})`,
          `Address: ${vc.address}`,
        ],
        "FICTIONAL DOCUMENT generated for the Mata Hari MVP-01 prototype. Not a COMELEC form; no real person is named.",
      );
      files.push({ documentId: docId, contentType: "application/pdf", sizeBytes: Math.round((base64.length * 3) / 4), base64 });
      if (a.status === "pending_review") {
        approvals.push({
          ...scope,
          module: "watchers",
          entityType: "watcher_appointment",
          entityId: a.id,
          title: `Confirm watcher appointment: ${w.fullName}, ${c.clusterCode}`,
          detail: `${vc.name}, ${c.pollingPlace}. Signed document uploaded; checklist complete.`,
          requestedBy: watcherAdmin,
          createdAt: a.updatedAt as Date,
        });
      }
    }
    for (let i = 0; i < docs.length; i += 200) await db.insert(schema.documents).values(docs.slice(i, i + 200));
    for (let i = 0; i < files.length; i += 100) await db.insert(schema.documentFiles).values(files.slice(i, i + 100));
    for (let i = 0; i < appointments.length; i += 200) await db.insert(schema.watcherAppointments).values(appointments.slice(i, i + 200));
    if (approvals.length) await db.insert(schema.approvalRequests).values(approvals);

    /* --------------------------- Verifier history -------------------------- */
    if (reference) {
      const refRecords = watchers
        .filter((w) => w.verificationStatus === "verified")
        .map((w) => ({ referenceId: reference.id, nameKey: w.nameKey, barangayId: w.barangayId!, cityId: geo.find((g) => g.id === w.barangayId)?.parentId ?? null }));
      for (let i = 0; i < refRecords.length; i += 300) await db.insert(schema.voterReferenceRecords).values(refRecords.slice(i, i + 300));
      const requests = watchers
        .filter((w) => w.verificationStatus !== "pending")
        .map((w) => {
          const review = verifiedToReview.includes(w.id!);
          return {
            ...scope,
            module: "watchers" as const,
            purpose: "Watcher qualification check",
            subjectType: "watcher",
            subjectId: w.id!,
            subjectLabel: `${w.watcherId} ${w.fullName}`,
            referenceId: reference.id,
            automatedResult: review ? ("geographic_discrepancy" as const) : ("verified" as const),
            status: review ? ("manual_review" as const) : ("verified" as const),
            candidateCount: 1,
            requiresReview: review,
            requestedBy: watcherAdmin,
            reviewedBy: review ? null : verifierUser,
            resolvedAt: review ? null : w.verificationDate,
            createdAt: (w.verificationDate as Date) ?? new Date(),
          };
        });
      for (let i = 0; i < requests.length; i += 200) await db.insert(schema.verificationRequests).values(requests.slice(i, i + 200));
    }

    /* ---------------- Pending v2 reference (Principal A only) ---------------- */
    if (plan.code === "PRN-A") {
      // Re-clustering in one city: two clusters merge, one new cluster is added.
      const calambaCenters = new Set(centers.filter((c) => c.code.startsWith("VC-CAL")).map((c) => c.id));
      const calamba = clusters.filter((c) => calambaCenters.has(c.votingCenterId));
      const merged = calamba.slice(1, 3);
      const [v2] = await db
        .insert(schema.precinctVersions)
        .values({
          ...scope,
          label: `${plan.province} Project of Precincts v2 (Calamba re-clustering)`,
          source: "Simulated supplementary publication. Not official data.",
          publicationVersion: "SIM-2026.2",
          referenceDate: "2026-11-20",
          fileName: "pop_laguna_v2.csv",
          status: "pending",
          importedBy: watcherAdmin,
          createdAt: daysAgo(0.4),
        })
        .returning();
      const centerMap = new Map(centers.map((c) => [c.id!, crypto.randomUUID()]));
      await db.insert(schema.votingCenters).values(centers.map((c) => ({ ...c, id: centerMap.get(c.id!)!, versionId: v2.id })));
      const v2Clusters: Cluster[] = clusters
        .filter((c) => c.id !== merged[1]?.id)
        .map((c) => ({
          ...c,
          id: crypto.randomUUID(),
          versionId: v2.id,
          votingCenterId: centerMap.get(c.votingCenterId)!,
          registeredVoters: c.id === merged[0]?.id ? c.registeredVoters! + merged[1].registeredVoters! : c.registeredVoters,
          establishedPrecincts: c.id === merged[0]?.id ? [...c.establishedPrecincts, ...merged[1].establishedPrecincts] : c.establishedPrecincts,
          lastVerifiedAt: null,
        }));
      const lastCal = calamba.at(-1)!;
      v2Clusters.push({
        ...lastCal,
        id: crypto.randomUUID(),
        versionId: v2.id,
        votingCenterId: centerMap.get(lastCal.votingCenterId)!,
        clusterCode: `CAL-${String(calamba.length + 1).padStart(4, "0")}`,
        pollingPlace: "Annex Room 1",
        registeredVoters: 455,
        establishedPrecincts: ["0901A", "0902A"],
        lastVerifiedAt: null,
      });
      for (let i = 0; i < v2Clusters.length; i += 200) await db.insert(schema.clusteredPrecincts).values(v2Clusters.slice(i, i + 200));
      await db
        .update(schema.precinctVersions)
        .set({
          votingCenterCount: centers.length,
          clusterCount: v2Clusters.length,
          precinctCount: v2Clusters.reduce((s, c) => s + c.establishedPrecincts.length, 0),
          registeredVoters: sum(v2Clusters),
        })
        .where(eq(schema.precinctVersions.id, v2.id));

      // The foundation seed already queued a review of the Calamba reference: point it at v2.
      const [queued] = await db
        .select()
        .from(schema.approvalRequests)
        .where(and(eq(schema.approvalRequests.principalId, principal.id), eq(schema.approvalRequests.entityType, "precinct_reference"), eq(schema.approvalRequests.status, "pending")))
        .limit(1);
      const approval = {
        entityType: "precinct_version",
        entityId: v2.id,
        title: "Approve precinct reference v2: Calamba re-clustering",
        detail: `${v2Clusters.length} clustered precincts. 2 clusters merged (${merged.map((m) => m.clusterCode).join(" + ")}), 1 added. Appointments are re-linked by cluster code when approved.`,
      };
      if (queued) await db.update(schema.approvalRequests).set(approval).where(eq(schema.approvalRequests.id, queued.id));
      else await db.insert(schema.approvalRequests).values({ ...scope, module: "watchers", requestedBy: watcherAdmin, ...approval });
    }

    /* ----------------------------- Freshness ------------------------------ */
    const [source] = await db
      .select()
      .from(schema.dataSources)
      .where(and(eq(schema.dataSources.principalId, principal.id), eq(schema.dataSources.electionId, election.id), eq(schema.dataSources.module, "watchers")))
      .limit(1);
    const freshness = { name: "COMELEC Project of Precincts", version: "v1 (simulated SIM-2026.1)", status: plan.code === "PRN-A" ? "v2 awaiting approval" : "Current", lastUpdatedAt: daysAgo(20) };
    if (source) await db.update(schema.dataSources).set(freshness).where(eq(schema.dataSources.id, source.id));
    else await db.insert(schema.dataSources).values({ ...scope, module: "watchers", ...freshness });

    await db.insert(schema.auditLogs).values([
      { ...scope, userId: watcherAdmin, module: "watchers", action: "precincts.import", summary: `Imported ${plan.province} Project of Precincts v1 (${clusters.length} clustered precincts)`, createdAt: daysAgo(21) },
      { ...scope, userId: userByHandle("admin")?.id, module: "watchers", action: "precincts.approve", summary: `Approved ${plan.province} Project of Precincts v1 as the current reference`, createdAt: daysAgo(20) },
      { ...scope, userId: watcherAdmin, module: "watchers", action: "watchers.bulk_register", summary: `Registered ${watchers.length} watchers`, createdAt: daysAgo(14) },
    ]);
  }
  return true;
}
