import "server-only";

import { and, inArray, lt, notInArray } from "drizzle-orm";
import {
  auditLogs,
  db as defaultDb,
  fraudAssessments,
  riskEvents,
  sessions,
  transfers,
} from "@repo/database";
import { RETENTION_POLICY } from "../risk/privacy/retention";
import type { RetentionSweepResult } from "./contracts";
import { SafetyError } from "./errors";
import {
  LEGAL_HOLD_ACTIONS,
  ageInDays,
  isSubjectHeld,
  planRetention,
  type LegalHold,
} from "./retention";
import { MS_PER_DAY } from "./pure";

type Database = typeof defaultDb;

export interface RetentionServiceDependencies {
  database?: Database;
  now?: () => Date;
}

/** Maximum rows anonymised per category and per run. */
export const RETENTION_BATCH_SIZE = 500;

interface HoldEventRow {
  id: string;
  action: string;
  entityId: string | null;
  meta: Record<string, unknown>;
  createdAt: Date;
}

function textMeta(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Retention and anonymisation job for identifier/device data.
 *
 * It never touches the append-only decision logs (`analyst_decisions`,
 * `audit_logs`): those are evidence and follow their own windows. Legal holds
 * are themselves append-only audit entries (`privacy.legal_hold_created` /
 * `privacy.legal_hold_released`), so a hold survives restarts without a new
 * table and its history cannot be edited.
 */
export function createRetentionService(deps: RetentionServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());

  async function loadHoldEvents(): Promise<HoldEventRow[]> {
    const rows = await database
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityId: auditLogs.entityId,
        meta: auditLogs.meta,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(inArray(auditLogs.action, [LEGAL_HOLD_ACTIONS.created, LEGAL_HOLD_ACTIONS.released]))
      .orderBy(auditLogs.createdAt, auditLogs.id);
    return rows.map((row) => ({ ...row, meta: row.meta ?? {} }));
  }

  function holdsFromEvents(events: readonly HoldEventRow[]): LegalHold[] {
    const holds = new Map<string, LegalHold>();
    for (const event of events) {
      const holdId = textMeta(event.meta, "holdId") ?? event.id;
      if (event.action === LEGAL_HOLD_ACTIONS.released) {
        holds.delete(holdId);
        continue;
      }
      const subjectUserId = textMeta(event.meta, "subjectUserId") ?? event.entityId;
      if (!subjectUserId) continue;
      const expiresAtRaw = textMeta(event.meta, "expiresAt");
      const expiresAt = expiresAtRaw ? new Date(expiresAtRaw) : null;
      holds.set(holdId, {
        id: holdId,
        subjectUserId,
        reason: textMeta(event.meta, "reason") ?? "legal_hold",
        reference: textMeta(event.meta, "reference"),
        createdAt: event.createdAt,
        expiresAt: expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
      });
    }
    return [...holds.values()];
  }

  async function listLegalHolds(): Promise<LegalHold[]> {
    return holdsFromEvents(await loadHoldEvents());
  }

  async function sweep(input: { dryRun?: boolean } = {}): Promise<RetentionSweepResult> {
    const dryRun = input.dryRun !== false;
    const at = now();
    const holds = await listLegalHolds();
    const cutoffFor = (category: keyof typeof RETENTION_POLICY): Date =>
      new Date(at.getTime() - RETENTION_POLICY[category].retentionDays * MS_PER_DAY);

    const result: RetentionSweepResult = {
      dryRun,
      scanned: 0,
      anonymised: 0,
      keptByHold: 0,
      keptWithinWindow: 0,
      categories: {},
    };
    const slot = (name: string) =>
      (result.categories[name] ??= { scanned: 0, anonymised: 0, held: 0 });

    /**
     * Apply the pure policy to one batch and return the ids to anonymise.
     * A legal hold on any subject of the row always wins over the window.
     */
    function planRows(
      name: string,
      category: keyof typeof RETENTION_POLICY,
      rows: readonly {
        id: string;
        createdAt: Date;
        subjects: readonly (string | null | undefined)[];
      }[],
    ): string[] {
      const decisions = planRetention(
        rows.map((row) => ({
          id: row.id,
          category,
          ageDays: ageInDays(row.createdAt, at),
          legalHold: row.subjects.some((subject) => isSubjectHeld(holds, subject, at)),
        })),
      );
      const entry = slot(name);
      entry.scanned += decisions.length;
      entry.held += decisions.filter((decision) => decision.reason === "legal_hold").length;
      const ids = decisions
        .filter((decision) => decision.action === "anonymise")
        .map((decision) => decision.id);
      entry.anonymised += ids.length;
      return ids;
    }

    // --- device window: raw network/device/session signals ------------------
    const deviceCutoff = cutoffFor("device");
    const riskRows = await database
      .select({ id: riskEvents.id, userId: riskEvents.userId, createdAt: riskEvents.createdAt })
      .from(riskEvents)
      .where(lt(riskEvents.createdAt, deviceCutoff))
      .limit(RETENTION_BATCH_SIZE);
    const riskAnonymise = planRows(
      "device",
      "device",
      riskRows.map((row) => ({ ...row, subjects: [row.userId] })),
    );

    const assessmentRows = await database
      .select({
        id: fraudAssessments.id,
        actorUserId: fraudAssessments.actorUserId,
        beneficiaryId: fraudAssessments.beneficiaryId,
        createdAt: fraudAssessments.createdAt,
      })
      .from(fraudAssessments)
      .where(lt(fraudAssessments.createdAt, deviceCutoff))
      .limit(RETENTION_BATCH_SIZE);
    const assessmentAnonymise = planRows(
      "device",
      "device",
      assessmentRows.map((row) => ({
        ...row,
        subjects: [row.actorUserId, row.beneficiaryId],
      })),
    );

    const sessionRows = await database
      .select({ id: sessions.id, userId: sessions.userId, createdAt: sessions.createdAt })
      .from(sessions)
      .where(lt(sessions.createdAt, deviceCutoff))
      .limit(RETENTION_BATCH_SIZE);
    const sessionAnonymise = planRows(
      "session",
      "device",
      sessionRows.map((row) => ({ ...row, subjects: [row.userId] })),
    );

    // --- decision window: identifiers attached to a kept decision -----------
    const decisionCutoff = cutoffFor("decision");
    const decisionRows = await database
      .select({
        id: fraudAssessments.id,
        actorUserId: fraudAssessments.actorUserId,
        beneficiaryId: fraudAssessments.beneficiaryId,
        createdAt: fraudAssessments.createdAt,
      })
      .from(fraudAssessments)
      .where(lt(fraudAssessments.createdAt, decisionCutoff))
      .limit(RETENTION_BATCH_SIZE);
    const decisionAnonymise = planRows(
      "decision",
      "decision",
      decisionRows.map((row) => ({
        ...row,
        subjects: [row.actorUserId, row.beneficiaryId],
      })),
    );

    // --- payment window: free-text and counterparty identifiers -------------
    const paymentCutoff = cutoffFor("payment");
    const transferRows = await database
      .select({
        id: transfers.id,
        senderUserId: transfers.senderUserId,
        recipientUserId: transfers.recipientUserId,
        createdAt: transfers.createdAt,
      })
      .from(transfers)
      .where(lt(transfers.createdAt, paymentCutoff))
      .limit(RETENTION_BATCH_SIZE);
    const transferAnonymise = planRows(
      "payment",
      "payment",
      transferRows.map((row) => ({
        ...row,
        subjects: [row.senderUserId, row.recipientUserId],
      })),
    );

    // --- audit window: keep the event, drop who and the free-form payload ---
    // Hold events themselves are excluded: scrubbing them would silently
    // release a hold that is still supposed to preserve other records.
    const auditCutoff = cutoffFor("audit");
    const auditRows = await database
      .select({
        id: auditLogs.id,
        actorUserId: auditLogs.actorUserId,
        entityId: auditLogs.entityId,
        meta: auditLogs.meta,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .where(
        and(
          lt(auditLogs.createdAt, auditCutoff),
          notInArray(auditLogs.action, [LEGAL_HOLD_ACTIONS.created, LEGAL_HOLD_ACTIONS.released]),
        ),
      )
      .limit(RETENTION_BATCH_SIZE);
    const auditAnonymise = planRows(
      "audit",
      "audit",
      auditRows.map((row) => {
        const subject = row.meta["subjectUserId"];
        return {
          id: row.id,
          createdAt: row.createdAt,
          subjects: [typeof subject === "string" ? subject : null, row.entityId, row.actorUserId],
        };
      }),
    );

    if (!dryRun) {
      if (riskAnonymise.length > 0) {
        await database
          .update(riskEvents)
          .set({ ipAddress: null, userAgent: null })
          .where(inArray(riskEvents.id, riskAnonymise));
      }
      if (assessmentAnonymise.length > 0) {
        await database
          .update(fraudAssessments)
          .set({ ipAddress: null, deviceId: null })
          .where(inArray(fraudAssessments.id, assessmentAnonymise));
      }
      if (sessionAnonymise.length > 0) {
        await database
          .update(sessions)
          .set({ ipAddress: null, userAgent: null })
          .where(inArray(sessions.id, sessionAnonymise));
      }
      if (decisionAnonymise.length > 0) {
        await database
          .update(fraudAssessments)
          .set({
            actorUserId: null,
            beneficiaryId: null,
            merchantId: null,
            deviceId: null,
            ipAddress: null,
          })
          .where(inArray(fraudAssessments.id, decisionAnonymise));
      }
      if (transferAnonymise.length > 0) {
        await database
          .update(transfers)
          .set({ recipientIdentifier: null, note: null })
          .where(inArray(transfers.id, transferAnonymise));
      }
      if (auditAnonymise.length > 0) {
        await database
          .update(auditLogs)
          .set({ actorUserId: null, entityId: null, meta: { redacted: true } })
          .where(inArray(auditLogs.id, auditAnonymise));
      }
      // The destructive run audits itself, with counts only.
      await database.insert(auditLogs).values({
        actorUserId: null,
        action: "privacy.retention_sweep",
        entityType: "retention",
        entityId: null,
        meta: { dryRun: false, at: at.toISOString(), categories: result.categories },
      });
    }

    const entries = Object.values(result.categories);
    result.scanned = entries.reduce((total, entry) => total + entry.scanned, 0);
    result.anonymised = entries.reduce((total, entry) => total + entry.anonymised, 0);
    result.keptByHold = entries.reduce((total, entry) => total + entry.held, 0);
    result.keptWithinWindow = result.scanned - result.anonymised - result.keptByHold;
    return result;
  }

  async function purgeIdentifierColumnsForSubject(
    subjectUserId: string,
    input: { dryRun?: boolean } = {},
  ): Promise<{ anonymised: number; held: boolean }> {
    const at = now();
    const holds = await listLegalHolds();
    if (isSubjectHeld(holds, subjectUserId, at)) return { anonymised: 0, held: true };
    const dryRun = input.dryRun !== false;
    const identifierCutoff = new Date(
      at.getTime() - RETENTION_POLICY.identifier.retentionDays * MS_PER_DAY,
    );
    const rows = await database
      .select({ id: fraudAssessments.id })
      .from(fraudAssessments)
      .where(
        and(
          lt(fraudAssessments.createdAt, identifierCutoff),
          inArray(fraudAssessments.actorUserId, [subjectUserId]),
        ),
      )
      .limit(RETENTION_BATCH_SIZE);
    if (!dryRun && rows.length > 0) {
      await database
        .update(fraudAssessments)
        .set({ ipAddress: null, deviceId: null })
        .where(
          inArray(
            fraudAssessments.id,
            rows.map((row) => row.id),
          ),
        );
    }
    return { anonymised: rows.length, held: false };
  }

  async function recordHoldEvent(input: {
    actorUserId: string;
    action: string;
    subjectUserId: string;
    meta: Record<string, unknown>;
  }): Promise<void> {
    try {
      await database.insert(auditLogs).values({
        actorUserId: input.actorUserId,
        action: input.action,
        entityType: "data_subject",
        entityId: input.subjectUserId,
        meta: input.meta,
      });
    } catch (error) {
      throw new SafetyError("SAFETY_PERSISTENCE_FAILED", "The legal hold could not be recorded", {
        cause: error,
      });
    }
  }

  return { sweep, purgeIdentifierColumnsForSubject, listLegalHolds, recordHoldEvent };
}

export type RetentionService = ReturnType<typeof createRetentionService>;
