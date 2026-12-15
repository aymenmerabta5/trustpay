import "server-only";

import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, or, sql } from "drizzle-orm";
import {
  analystQueue,
  auditLogs,
  checkoutSessions,
  contacts,
  db as defaultDb,
  fraudAssessments,
  invoices,
  merchants,
  sessions,
  transfers,
  userProfiles,
  users,
} from "@repo/database";
import { redactSensitiveText } from "@repo/modules/privacy";
import type {
  AnalystCasePage,
  CustomerFraudReport,
  DailyLimitStatus,
  FraudReportInput,
  FraudReportResult,
  LegalHoldInput,
  LegalHoldRecord,
  ReceiptVerification,
  RetentionSweepResult,
  SafetyActor,
  SafetyOverview,
  TrustedMerchant,
} from "./contracts";
import { SafetyError } from "./errors";
import {
  DAILY_LIMIT_OVERRIDE_ENV,
  DEFAULT_DAY_OFFSET_MINUTES,
  DEFAULT_LIMIT_CURRENCY,
  MS_PER_DAY,
  dailyLimitForKycTier,
  evaluateDailyLimit,
  isUuid,
  normalizeFraudReasonCodes,
  normalizeReceiptReference,
  parseDailyLimitOverride,
  startOfLocalDay,
} from "./pure";
import { requireSafetyPermission } from "./rbac";
import { LEGAL_HOLD_ACTIONS, isLegalHoldActive } from "./retention";
import { createRetentionService } from "./retention-service";
import {
  ANALYST_CASE_FIELDS,
  caseProjectionRoleFor,
  projectAnalystCase,
} from "../risk/privacy/analyst-dto";
import { auditSensitiveRead, type SensitiveReadAuditPort } from "../risk/privacy/audit-read";
import { hashIdentifier, maskIdentifier } from "../risk/privacy/retention";
import { resolvePrivacyPepper } from "../risk/privacy/pepper";

type Database = typeof defaultDb;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Executor = Database | Tx;

export interface SafetyServiceDependencies {
  database?: Database;
  now?: () => Date;
  /** Explicit pepper (tests); otherwise resolved from server configuration. */
  pepper?: string;
  env?: Record<string, string | undefined>;
  dayOffsetMinutes?: number;
}

const MAX_DETAILS_LENGTH = 2000;

function requireActor(actor: SafetyActor | null | undefined): SafetyActor {
  if (!actor?.userId?.trim()) {
    throw new SafetyError("SAFETY_UNAUTHENTICATED", "Authentication is required");
  }
  return { userId: actor.userId, role: actor.role ?? null };
}

function isAdminRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "superAdmin";
}

async function persist<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SafetyError) throw error;
    throw new SafetyError(
      "SAFETY_PERSISTENCE_FAILED",
      "The safety operation could not be committed",
      {
        cause: error,
      },
    );
  }
}

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Customer-protection and privacy-enforcement service.
 *
 * It works on the existing schema only: trusted merchants are trusted
 * `contacts` rows for merchant owners, a freeze is the account's `banned`
 * state with an explicit reason, fraud reports become real `analyst_queue`
 * rows, receipts are verified against `invoices`, and legal holds are
 * append-only `audit_logs` events consumed by the retention job.
 */
export function createSafetyService(deps: SafetyServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());
  const env = deps.env ?? (typeof process === "undefined" ? {} : process.env);
  const dayOffsetMinutes = deps.dayOffsetMinutes ?? DEFAULT_DAY_OFFSET_MINUTES;
  const retention = createRetentionService({ database, now });

  const auditPort: SensitiveReadAuditPort = {
    record: async (entry) => {
      await database.insert(auditLogs).values({
        actorUserId: entry.actorUserId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        meta: entry.meta ?? {},
      });
    },
  };

  function pepper(): string | undefined {
    if (deps.pepper !== undefined) return deps.pepper;
    return resolvePrivacyPepper(env).pepper;
  }

  async function appendAudit(
    executor: Executor,
    entry: {
      actorUserId: string | null;
      action: string;
      entityType: string;
      entityId?: string | null;
      meta?: Record<string, unknown>;
    },
  ): Promise<void> {
    await executor.insert(auditLogs).values({
      actorUserId: entry.actorUserId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      meta: entry.meta ?? {},
    });
  }

  async function kycLevelOf(userId: string): Promise<string> {
    const [row] = await database
      .select({ kycLevel: userProfiles.kycLevel })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    return row?.kycLevel ?? "none";
  }

  function limitFor(kycLevel: string): { limitMinor: number; source: DailyLimitStatus["source"] } {
    const override = parseDailyLimitOverride(env[DAILY_LIMIT_OVERRIDE_ENV]);
    if (override !== null) return { limitMinor: override, source: "server-override" };
    return { limitMinor: dailyLimitForKycTier(kycLevel), source: "kyc-tier" };
  }

  async function spentToday(
    userId: string,
    currency: string,
  ): Promise<{ spentMinor: number; windowStart: Date }> {
    const windowStart = startOfLocalDay(now(), dayOffsetMinutes);
    const [transferRow] = await database
      .select({ total: sql<string>`coalesce(sum(${transfers.amountMinor}), 0)::text` })
      .from(transfers)
      .where(
        and(
          eq(transfers.senderUserId, userId),
          eq(transfers.currency, currency),
          eq(transfers.status, "completed"),
          gte(transfers.createdAt, windowStart),
        ),
      );
    const [checkoutRow] = await database
      .select({ total: sql<string>`coalesce(sum(${checkoutSessions.amountMinor}), 0)::text` })
      .from(checkoutSessions)
      .where(
        and(
          eq(checkoutSessions.payerUserId, userId),
          eq(checkoutSessions.currency, currency),
          gte(checkoutSessions.paidAt, windowStart),
        ),
      );
    return {
      spentMinor: toNumber(transferRow?.total) + toNumber(checkoutRow?.total),
      windowStart,
    };
  }

  async function dailyLimitStatus(
    actor: SafetyActor,
    currency = DEFAULT_LIMIT_CURRENCY,
  ): Promise<DailyLimitStatus> {
    const kycLevel = await kycLevelOf(actor.userId);
    const { limitMinor, source } = limitFor(kycLevel);
    const { spentMinor, windowStart } = await spentToday(actor.userId, currency);
    const remainingMinor = Math.max(limitMinor - spentMinor, 0);
    return {
      currency,
      limitMinor,
      spentMinor,
      remainingMinor,
      exhausted: remainingMinor === 0,
      windowStart: windowStart.toISOString(),
      source,
    };
  }

  async function getOverview(actorInput: SafetyActor): Promise<SafetyOverview> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:self");
    const [userRow] = await database
      .select({ banned: users.banned, banReason: users.banReason })
      .from(users)
      .where(eq(users.id, actor.userId))
      .limit(1);
    if (!userRow) throw new SafetyError("SAFETY_FORBIDDEN", "Account was not found");
    const [kycLevel, dailyLimit, trusted] = await Promise.all([
      kycLevelOf(actor.userId),
      dailyLimitStatus(actor),
      database
        .select({ id: contacts.id })
        .from(contacts)
        .innerJoin(merchants, eq(merchants.ownerUserId, contacts.contactUserId))
        .where(and(eq(contacts.userId, actor.userId), eq(contacts.isTrusted, true))),
    ]);
    return {
      frozen: userRow.banned === true,
      freezeReason: userRow.banned ? (userRow.banReason ?? "CUSTOMER_FREEZE") : null,
      kycLevel,
      dailyLimit,
      trustedMerchantCount: trusted.length,
    };
  }

  async function assertPaymentAllowed(
    actorInput: SafetyActor,
    input: { amountMinor: number; currency?: string },
  ): Promise<DailyLimitStatus> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:self");
    const status = await dailyLimitStatus(actor, input.currency ?? DEFAULT_LIMIT_CURRENCY);
    const evaluation = evaluateDailyLimit({
      limitMinor: status.limitMinor,
      spentMinor: status.spentMinor,
      amountMinor: input.amountMinor,
    });
    if (!evaluation.allowed) {
      throw new SafetyError(
        "SAFETY_DAILY_LIMIT_EXCEEDED",
        "This payment exceeds your remaining daily limit",
        {
          meta: {
            limitMinor: status.limitMinor,
            spentMinor: status.spentMinor,
            remainingMinor: status.remainingMinor,
            exceededByMinor: evaluation.exceededByMinor,
            currency: status.currency,
          },
        },
      );
    }
    return status;
  }

  async function listTrustedMerchants(actorInput: SafetyActor): Promise<TrustedMerchant[]> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:self");
    const rows = await database
      .select({
        merchantId: merchants.id,
        businessName: merchants.businessName,
        slug: merchants.slug,
        ownerUserId: merchants.ownerUserId,
        trustedAt: contacts.updatedAt,
      })
      .from(contacts)
      .innerJoin(merchants, eq(merchants.ownerUserId, contacts.contactUserId))
      .where(and(eq(contacts.userId, actor.userId), eq(contacts.isTrusted, true)))
      .orderBy(desc(contacts.updatedAt));
    return rows.map((row) => ({ ...row, trustedAt: row.trustedAt.toISOString() }));
  }

  async function setMerchantTrusted(
    actorInput: SafetyActor,
    input: { merchantId: string; trusted: boolean },
  ): Promise<{ merchantId: string; trusted: boolean }> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:self");
    const [merchant] = await database
      .select({ id: merchants.id, ownerUserId: merchants.ownerUserId })
      .from(merchants)
      .where(eq(merchants.id, input.merchantId))
      .limit(1);
    if (!merchant) {
      throw new SafetyError("SAFETY_MERCHANT_NOT_FOUND", "Merchant was not found");
    }
    if (merchant.ownerUserId === actor.userId) {
      throw new SafetyError("SAFETY_INVALID_INPUT", "You cannot trust your own merchant account");
    }
    await persist(async () => {
      await database.transaction(async (tx) => {
        await tx
          .insert(contacts)
          .values({
            userId: actor.userId,
            contactUserId: merchant.ownerUserId,
            label: "",
            isTrusted: input.trusted,
          })
          .onConflictDoUpdate({
            target: [contacts.userId, contacts.contactUserId],
            set: { isTrusted: input.trusted, updatedAt: now() },
          });
        await appendAudit(tx, {
          actorUserId: actor.userId,
          action: input.trusted ? "safety.merchant_trusted" : "safety.merchant_untrusted",
          entityType: "merchant",
          entityId: merchant.id,
          meta: {},
        });
      });
    });
    return { merchantId: merchant.id, trusted: input.trusted };
  }

  async function freezeAccount(
    actorInput: SafetyActor,
    input: { reason?: string } = {},
  ): Promise<{ frozen: boolean; reason: string }> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:freeze");
    const reasonText = redactSensitiveText(input.reason ?? "")
      .text.trim()
      .slice(0, 200);
    const reason = reasonText.length > 0 ? `CUSTOMER_FREEZE: ${reasonText}` : "CUSTOMER_FREEZE";
    const frozen = await persist(async () => {
      const at = now();
      const [row] = await database
        .update(users)
        .set({ banned: true, banReason: reason, banExpires: null, updatedAt: at })
        .where(eq(users.id, actor.userId))
        .returning({ id: users.id, banned: users.banned });
      if (!row) throw new SafetyError("SAFETY_FORBIDDEN", "Account was not found");
      // A freeze must also end existing sessions, otherwise a stolen session
      // keeps working until it expires.
      await database.delete(sessions).where(eq(sessions.userId, actor.userId));
      await appendAudit(database, {
        actorUserId: actor.userId,
        action: "safety.account_frozen",
        entityType: "user",
        entityId: actor.userId,
        meta: { reason },
      });
      return row.banned === true;
    });
    return { frozen, reason };
  }

  async function reportFraud(
    actorInput: SafetyActor,
    input: FraudReportInput,
  ): Promise<FraudReportResult> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:report");
    const reasonCodes = normalizeFraudReasonCodes(input.reasonCodes);
    const details = redactSensitiveText(input.details ?? "")
      .text.trim()
      .slice(0, MAX_DETAILS_LENGTH);
    const txnId = input.txnId?.trim()
      ? input.txnId.trim().slice(0, 128)
      : `customer-report:${randomUUID()}`;
    const receiptReference = normalizeReceiptReference(input.receiptReference);
    const evidenceRefs: Record<string, unknown> = {
      channel: "customer_report",
      reporterUserId: actor.userId,
      checkoutSessionId: input.checkoutSessionId?.trim() || null,
      merchantId: input.merchantId?.trim() || null,
      receiptReference,
    };

    return await persist(async () => {
      const inserted = await database.transaction(async (tx) => {
        const [row] = await tx
          .insert(analystQueue)
          .values({
            txnId,
            environment: "sandbox",
            flaggedBy: "customer",
            decision: "review",
            reasonCodes,
            priority: 2,
            status: "pending",
            notes: details.length > 0 ? details : null,
            evidenceRefs,
          })
          .onConflictDoNothing()
          .returning({ id: analystQueue.id, status: analystQueue.status });
        if (!row) return null;
        await appendAudit(tx, {
          actorUserId: actor.userId,
          action: "safety.fraud_reported",
          entityType: "analyst_queue",
          entityId: row.id,
          meta: { reasonCodes, channel: "customer_report" },
        });
        return row;
      });

      if (inserted) return { queueId: inserted.id, reference: txnId, status: inserted.status };

      const [existing] = await database
        .select({
          id: analystQueue.id,
          status: analystQueue.status,
          evidenceRefs: analystQueue.evidenceRefs,
        })
        .from(analystQueue)
        .where(eq(analystQueue.txnId, txnId))
        .limit(1);
      if (!existing) {
        throw new SafetyError("SAFETY_PERSISTENCE_FAILED", "The report could not be queued");
      }
      const reporter = existing.evidenceRefs?.reporterUserId;
      if (reporter !== actor.userId) {
        throw new SafetyError("SAFETY_FORBIDDEN", "An open case already exists for this payment");
      }
      return { queueId: existing.id, reference: txnId, status: existing.status };
    });
  }

  async function listMyFraudReports(actorInput: SafetyActor): Promise<CustomerFraudReport[]> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:self");
    const rows = await database
      .select({
        txnId: analystQueue.txnId,
        status: analystQueue.status,
        disposition: analystQueue.disposition,
        decision: analystQueue.decision,
        flaggedAt: analystQueue.flaggedAt,
      })
      .from(analystQueue)
      .where(
        and(
          eq(analystQueue.flaggedBy, "customer"),
          sql`${analystQueue.evidenceRefs}->>'reporterUserId' = ${actor.userId}`,
        ),
      )
      .orderBy(desc(analystQueue.flaggedAt))
      .limit(50);
    return rows.map((row) => ({
      reference: row.txnId,
      status: row.status,
      disposition: row.disposition,
      decision: row.decision,
      flaggedAt: row.flaggedAt.toISOString(),
    }));
  }

  async function verifyReceipt(
    actorInput: SafetyActor,
    input: { reference: string },
  ): Promise<ReceiptVerification> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "safety:self");
    const reference = normalizeReceiptReference(input.reference);
    if (!reference) {
      throw new SafetyError("SAFETY_INVALID_INPUT", "A valid receipt reference is required");
    }
    const match = or(
      eq(invoices.number, reference),
      isUuid(reference) ? eq(invoices.id, reference) : undefined,
    );
    const rows = await database.select().from(invoices).where(match).limit(5);
    const admin = isAdminRole(actor.role);
    const authorized: typeof rows = [];
    for (const row of rows) {
      if (admin || row.payerUserId === actor.userId) {
        authorized.push(row);
        continue;
      }
      const [merchant] = await database
        .select({ ownerUserId: merchants.ownerUserId })
        .from(merchants)
        .where(eq(merchants.id, row.merchantId))
        .limit(1);
      if (merchant?.ownerUserId === actor.userId) authorized.push(row);
    }
    if (rows.length > 0 && authorized.length === 0) {
      throw new SafetyError("SAFETY_FORBIDDEN", "This receipt belongs to another user");
    }
    const invoice = authorized[0];
    if (!invoice) {
      await auditSensitiveRead(auditPort, {
        actorUserId: actor.userId,
        purpose: "receipt_verification",
        entityType: "invoice",
        entityId: null,
        role: actor.role ?? null,
        fields: ["lookup"],
      });
      return { verified: false, reference };
    }
    const [merchant] = await database
      .select({ businessName: merchants.businessName })
      .from(merchants)
      .where(eq(merchants.id, invoice.merchantId))
      .limit(1);
    await auditSensitiveRead(auditPort, {
      actorUserId: actor.userId,
      purpose: "receipt_verification",
      entityType: "invoice",
      entityId: invoice.id,
      role: actor.role ?? null,
      fields: ["number", "amountMinor", "currency", "status", "paidAt"],
    });
    return {
      verified: true,
      reference: invoice.number,
      merchantName: merchant?.businessName ?? "TrustPay merchant",
      amountMinor: invoice.amountMinor,
      currency: invoice.currency,
      status: invoice.status,
      paidAt: invoice.paidAt?.toISOString() ?? null,
    };
  }

  async function listAnalystCases(
    actorInput: SafetyActor,
    input: { limit?: number; cursor?: string; status?: string } = {},
  ): Promise<AnalystCasePage> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "queue:read");
    const projectionRole = caseProjectionRoleFor(actor.role);
    if (!projectionRole) {
      throw new SafetyError("SAFETY_FORBIDDEN", "No case projection exists for this role");
    }
    const limit = Math.min(Math.max(input.limit ?? 20, 1), 100);
    const conditions = [input.status ? eq(analystQueue.status, input.status) : undefined].filter(
      (condition): condition is NonNullable<typeof condition> => condition !== undefined,
    );
    if (input.cursor) {
      const cursorDate = new Date(input.cursor);
      if (!Number.isNaN(cursorDate.getTime())) {
        conditions.push(sql`${analystQueue.flaggedAt} < ${cursorDate.toISOString()}::timestamptz`);
      }
    }
    const rows = await database
      .select({
        queueId: analystQueue.id,
        txnId: analystQueue.txnId,
        decision: analystQueue.decision,
        recommendedAction: analystQueue.recommendedAction,
        score: analystQueue.score,
        amountMinor: fraudAssessments.amountMinor,
        currency: fraudAssessments.currency,
        payerUserId: fraudAssessments.actorUserId,
        merchantId: fraudAssessments.merchantId,
        deviceId: fraudAssessments.deviceId,
        ipAddress: fraudAssessments.ipAddress,
        reasonCodes: analystQueue.reasonCodes,
        notes: analystQueue.notes,
        flaggedAt: analystQueue.flaggedAt,
      })
      .from(analystQueue)
      .leftJoin(fraudAssessments, eq(analystQueue.assessmentId, fraudAssessments.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(analystQueue.flaggedAt), desc(analystQueue.id))
      .limit(limit + 1);
    const page = rows.slice(0, limit);
    const items = page.map((row) => {
      const projected = projectAnalystCase(row, projectionRole, pepper());
      return { ...projected, flaggedAt: row.flaggedAt.toISOString() };
    });
    await auditSensitiveRead(auditPort, {
      actorUserId: actor.userId,
      purpose: "analyst_case_review",
      entityType: "analyst_queue",
      entityId: null,
      role: actor.role ?? null,
      fields: ANALYST_CASE_FIELDS,
    });
    return {
      items,
      nextCursor:
        rows.length > limit && page.length > 0
          ? (page[page.length - 1]?.flaggedAt.toISOString() ?? null)
          : null,
    };
  }

  async function getAnalystCase(
    actorInput: SafetyActor,
    queueId: string,
  ): Promise<Record<string, unknown>> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "queue:read");
    const projectionRole = caseProjectionRoleFor(actor.role);
    if (!projectionRole) {
      throw new SafetyError("SAFETY_FORBIDDEN", "No case projection exists for this role");
    }
    const [row] = await database
      .select({
        queueId: analystQueue.id,
        txnId: analystQueue.txnId,
        decision: analystQueue.decision,
        recommendedAction: analystQueue.recommendedAction,
        score: analystQueue.score,
        amountMinor: fraudAssessments.amountMinor,
        currency: fraudAssessments.currency,
        payerUserId: fraudAssessments.actorUserId,
        merchantId: fraudAssessments.merchantId,
        deviceId: fraudAssessments.deviceId,
        ipAddress: fraudAssessments.ipAddress,
        reasonCodes: analystQueue.reasonCodes,
        notes: analystQueue.notes,
        flaggedAt: analystQueue.flaggedAt,
      })
      .from(analystQueue)
      .leftJoin(fraudAssessments, eq(analystQueue.assessmentId, fraudAssessments.id))
      .where(eq(analystQueue.id, queueId))
      .limit(1);
    if (!row) {
      throw new SafetyError("SAFETY_ANALYST_CASE_NOT_FOUND", "Case was not found");
    }
    const projected = projectAnalystCase(row, projectionRole, pepper());
    await auditSensitiveRead(auditPort, {
      actorUserId: actor.userId,
      purpose: "analyst_case_review",
      entityType: "analyst_queue",
      entityId: queueId,
      role: actor.role ?? null,
      fields: ANALYST_CASE_FIELDS,
    });
    return { ...projected, flaggedAt: row.flaggedAt.toISOString() };
  }

  async function runRetentionSweep(
    actorInput: SafetyActor,
    input: { dryRun?: boolean } = {},
  ): Promise<RetentionSweepResult> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "retention:run");
    const result = await retention.sweep({ dryRun: input.dryRun !== false });
    await appendAudit(database, {
      actorUserId: actor.userId,
      action: "privacy.retention_sweep",
      entityType: "retention",
      entityId: null,
      meta: {
        dryRun: result.dryRun,
        scanned: result.scanned,
        anonymised: result.anonymised,
        held: result.keptByHold,
      },
    });
    return result;
  }

  async function createLegalHold(
    actorInput: SafetyActor,
    input: LegalHoldInput,
  ): Promise<{ holdId: string; subjectUserId: string; expiresAt: string | null }> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "retention:run");
    const subjectUserId = input.subjectUserId?.trim();
    if (!subjectUserId)
      throw new SafetyError("SAFETY_INVALID_INPUT", "A subject user id is required");
    const reason = redactSensitiveText(input.reason ?? "")
      .text.trim()
      .slice(0, 200);
    if (!reason) throw new SafetyError("SAFETY_INVALID_INPUT", "A hold reason is required");
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      throw new SafetyError("SAFETY_INVALID_INPUT", "expiresAt is not a valid date");
    }
    const holdId = randomUUID();
    await retention.recordHoldEvent({
      actorUserId: actor.userId,
      action: LEGAL_HOLD_ACTIONS.created,
      subjectUserId,
      meta: {
        holdId,
        subjectUserId,
        reason,
        reference: input.reference?.trim() || null,
        expiresAt: expiresAt?.toISOString() ?? null,
      },
    });
    return { holdId, subjectUserId, expiresAt: expiresAt?.toISOString() ?? null };
  }

  async function releaseLegalHold(
    actorInput: SafetyActor,
    input: { holdId: string; subjectUserId: string },
  ): Promise<{ released: boolean }> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "retention:run");
    const holdId = input.holdId?.trim();
    const subjectUserId = input.subjectUserId?.trim();
    if (!holdId || !subjectUserId) {
      throw new SafetyError("SAFETY_INVALID_INPUT", "holdId and subjectUserId are required");
    }
    await retention.recordHoldEvent({
      actorUserId: actor.userId,
      action: LEGAL_HOLD_ACTIONS.released,
      subjectUserId,
      meta: { holdId, subjectUserId },
    });
    return { released: true };
  }

  async function listLegalHolds(actorInput: SafetyActor): Promise<LegalHoldRecord[]> {
    const actor = requireActor(actorInput);
    requireSafetyPermission(actor, "audit:read");
    const holds = await retention.listLegalHolds();
    const at = now();
    const role = actor.role ?? null;
    return holds.map((hold) => ({
      id: hold.id,
      subjectUserId:
        role === "auditor"
          ? maskIdentifier(hold.subjectUserId)
          : hashIdentifier(hold.subjectUserId, pepper()),
      reason: hold.reason,
      reference: hold.reference,
      createdAt: hold.createdAt.toISOString(),
      expiresAt: hold.expiresAt?.toISOString() ?? null,
      active: isLegalHoldActive(hold, at),
    }));
  }

  return {
    getOverview,
    dailyLimitStatus,
    assertPaymentAllowed,
    listTrustedMerchants,
    setMerchantTrusted,
    freezeAccount,
    reportFraud,
    listMyFraudReports,
    verifyReceipt,
    listAnalystCases,
    getAnalystCase,
    runRetentionSweep,
    createLegalHold,
    releaseLegalHold,
    listLegalHolds,
  };
}

export type SafetyService = ReturnType<typeof createSafetyService>;

/** Exported for documentation/tests: the local-day window length. */
export const SAFETY_DAY_MS = MS_PER_DAY;
