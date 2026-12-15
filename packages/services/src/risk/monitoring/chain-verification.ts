import "server-only";

import { db as defaultDb, riskFailsafeEvents } from "@repo/database";
import type { RiskActor } from "../../ledger/contracts";
import { createFraudService } from "../fraud-service";
import { notifyAdministrators, type MonitoringNotificationPublisher } from "./alert-notifier";

type Database = typeof defaultDb;

export interface AuditChainVerificationRun {
  valid: boolean;
  truncated: boolean;
  chainLength: { analyst: number; decisionInputs: number };
  analystViolation: string | null;
  decisionInputViolation: string | null;
  /** Fail-safe row recorded when the chain is broken. */
  recordedEventId: string | null;
  notified: { delivered: number; failed: number; errors: string[] } | null;
}

const SYSTEM_VERIFIER: RiskActor = { userId: "system:chain-verifier", role: "superAdmin" };

/**
 * Run one full (paged) verification of both append-only chains and make a
 * broken chain loud: it is recorded in the fail-safe log and pushed to the
 * administrators' inboxes. A valid chain only returns its counts.
 */
export async function runAuditChainVerification(
  deps: {
    actor?: RiskActor;
    maxEntries?: number;
    batchSize?: number;
    database?: Database;
    notifications?: MonitoringNotificationPublisher | null;
    fraud?: Pick<ReturnType<typeof createFraudService>, "verifyAuditChains">;
  } = {},
): Promise<AuditChainVerificationRun> {
  const database = deps.database ?? defaultDb;
  const actor = deps.actor ?? SYSTEM_VERIFIER;
  const fraud = deps.fraud ?? createFraudService({ database });
  const result = await fraud.verifyAuditChains(actor, {
    ...(deps.maxEntries !== undefined ? { maxEntries: deps.maxEntries } : {}),
    ...(deps.batchSize !== undefined ? { batchSize: deps.batchSize } : {}),
  });
  const valid = result.analyst.valid && result.decisionInputs.valid;
  let recordedEventId: string | null = null;
  let notified: AuditChainVerificationRun["notified"] = null;
  if (!valid) {
    const reason = [
      "audit chain verification failed:",
      `analyst=${result.analyst.violation ?? "ok"}@${result.analyst.entryId ?? "-"}`,
      `decisionInputs=${result.decisionInputs.violation ?? "ok"}@${result.decisionInputs.entryId ?? "-"}`,
    ].join(" ");
    const [row] = await database
      .insert(riskFailsafeEvents)
      .values({
        actorUserId: actor.userId,
        action: "audit.chain_verify",
        mode: "fail_closed",
        reason,
        decision: "block",
      })
      .returning({ id: riskFailsafeEvents.id });
    recordedEventId = row?.id ?? null;
    if (deps.notifications) {
      notified = await notifyAdministrators(
        { notifications: deps.notifications, database },
        {
          kind: "risk.audit.chain_broken",
          title: "Audit chain verification failed",
          body: reason,
          href: "/admin/risk",
          data: { recordedEventId },
        },
      );
    }
  }
  return {
    valid,
    truncated: result.truncated,
    chainLength: result.chainLength,
    analystViolation: result.analyst.valid ? null : (result.analyst.violation ?? "unknown"),
    decisionInputViolation: result.decisionInputs.valid
      ? null
      : (result.decisionInputs.violation ?? "unknown"),
    recordedEventId,
    notified,
  };
}
