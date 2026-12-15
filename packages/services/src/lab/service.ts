import "server-only";

import { and, asc, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import {
  db as defaultDb,
  disputes,
  labDefenseSettings,
  labRunEvents,
  labRuns,
  refunds,
  riskRules,
  transfers,
  walletHolds,
  wallets,
} from "@repo/database";
import { createLedgerService } from "../ledger/index";
import type { AuditPort } from "../ledger/index";
import { isLedgerError } from "../ledger/errors";
import { createWalletService } from "../wallet/index";
import { createTransfersServiceForRequest } from "../transfers/index";
import { createRiskPort } from "../risk/index";
import { createLabDisputeAdapter, createLabRefundAdapter } from "./adapters";
import { QR_ADVERSARIAL_LAB, QR_ADVERSARIAL_LAB_SCENARIO } from "../risk/qr/qr-adversarial";
import type {
  GetDefensesInput,
  LabActor,
  LabDefenseRecord,
  LabRunEventRecord,
  LabRunRecord,
  LabScenarioRecord,
  ListRunEventsInput,
  ListRunsInput,
  ResetLabInput,
  ResetLabResult,
  RunScenarioInput,
  UpdateDefensesInput,
} from "./contracts";
import { LabError, isLabError } from "./errors";
import type {
  LabDisputesPort,
  LabLedgerPort,
  LabRefundsPort,
  LabRiskPort,
  LabTransfersPort,
  LabWalletPort,
} from "./ports";
import {
  LAB_CURRENCY,
  LAB_SCENARIOS,
  LAB_TARGET_BALANCES_MINOR,
  LAB_USER_IDS,
  defaultTargetForScenario,
  isLabScenarioCode,
  isLabUserId,
  scenarioByCode,
} from "./pure";
import { createLabRunner } from "./runner";

type Database = typeof defaultDb;

export interface LabServiceDependencies {
  database?: Database;
  ledger?: LabLedgerPort;
  risk?: LabRiskPort;
  audit?: AuditPort;
  wallet?: LabWalletPort;
  transfers?: LabTransfersPort;
  refunds?: LabRefundsPort;
  disputes?: LabDisputesPort;
  now?: () => Date;
}

function requireActor(actor: LabActor | null | undefined): LabActor {
  if (!actor?.userId?.trim()) {
    throw new LabError("LAB_UNAUTHENTICATED", "Authentication is required");
  }
  return actor;
}

function requireAdmin(actor: LabActor | null | undefined): LabActor {
  const checked = requireActor(actor);
  if (checked.role !== "admin" && checked.role !== "superAdmin") {
    throw new LabError("LAB_FORBIDDEN", "Administrator role is required");
  }
  return checked;
}

function clampLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? 20, 1), 100);
}

async function persistLab<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isLabError(error)) throw error;
    if (isLedgerError(error)) {
      throw new LabError("LAB_PERSISTENCE_FAILED", "The lab operation could not be committed", {
        cause: error,
      });
    }
    throw new LabError("LAB_PERSISTENCE_FAILED", "The lab operation could not be committed", {
      cause: error,
    });
  }
}

function toRunRecord(row: typeof labRuns.$inferSelect): LabRunRecord {
  return {
    id: row.id,
    scenario: row.scenario,
    status: row.status,
    targetUserId: row.targetUserId,
    outcome: (row.outcome as LabRunRecord["outcome"]) ?? null,
    defenseSummary: (row.defenseSummary as LabRunRecord["defenseSummary"]) ?? null,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
  };
}

function toEventRecord(row: typeof labRunEvents.$inferSelect): LabRunEventRecord {
  const meta =
    row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
      ? (row.meta as Record<string, string | number | boolean | null>)
      : {};
  return {
    id: row.id,
    labRunId: row.labRunId,
    kind: row.kind,
    actorUserId: row.actorUserId,
    message: row.message,
    meta,
    createdAt: row.createdAt,
  };
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id }), "utf8").toString(
    "base64url",
  );
}

function decodeCursor(cursor: string | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      createdAt: string;
      id: string;
    };
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string") {
      throw new Error("bad cursor");
    }
    const at = new Date(parsed.createdAt);
    if (Number.isNaN(at.getTime())) throw new Error("bad cursor");
    return { createdAt: at, id: parsed.id };
  } catch {
    throw new LabError("LAB_INVALID_INPUT", "Pagination cursor is invalid");
  }
}

export function createLabService(deps: LabServiceDependencies = {}) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());
  const ledger: LabLedgerPort =
    deps.ledger ?? (createLedgerService({ database }) as unknown as LabLedgerPort);
  const audit: AuditPort = deps.audit ?? ledger;
  const risk: LabRiskPort = deps.risk ?? createRiskPort();
  const wallet: LabWalletPort =
    deps.wallet ??
    (createWalletService({ database, ledger, risk, audit }) as unknown as LabWalletPort);
  const transfersPort: LabTransfersPort =
    deps.transfers ?? (createTransfersServiceForRequest() as unknown as LabTransfersPort);
  const refundsPort: LabRefundsPort = deps.refunds ?? createLabRefundAdapter({ database, ledger });
  const disputesPort: LabDisputesPort =
    deps.disputes ?? createLabDisputeAdapter({ database, ledger });
  const runner = createLabRunner({
    database,
    wallet,
    transfers: transfersPort,
    risk,
    refunds: refundsPort,
    disputes: disputesPort,
    now,
  });

  async function safeAudit(entry: Parameters<AuditPort["record"]>[0]): Promise<void> {
    try {
      await audit.record(entry);
    } catch {
      // Supplementary audit must never mask a committed lab operation.
    }
  }

  async function labFudingWalletId(): Promise<string> {
    const [row] = await database
      .select({ id: wallets.id })
      .from(wallets)
      .where(
        and(
          eq(wallets.kind, "system"),
          eq(wallets.systemKind, "lab_funding"),
          eq(wallets.currency, LAB_CURRENCY),
        ),
      )
      .orderBy(asc(wallets.createdAt))
      .limit(1);
    if (!row) {
      throw new LabError("LAB_WALLET_NOT_FOUND", "Lab funding wallet was not found");
    }
    return row.id;
  }

  async function labOperationalWallets(): Promise<(typeof wallets.$inferSelect)[]> {
    return await database
      .select()
      .from(wallets)
      .where(
        and(
          inArray(wallets.ownerUserId, [...LAB_USER_IDS]),
          eq(wallets.currency, LAB_CURRENCY),
          eq(wallets.kind, "user"),
        ),
      )
      .orderBy(asc(wallets.ownerUserId), asc(wallets.createdAt));
  }

  /**
   * Restore lab wallets to known balances via balanced ledger postings
   * against `lab_funding`, after releasing active holds and deleting
   * lab-run payment artifacts (transfers/refunds/disputes whose
   * idempotency keys carry the `lab:` runner prefix) so velocity windows
   * start clean. Ledger history itself is never deleted.
   */
  async function resetSandboxInternal(
    adminUserId: string,
  ): Promise<{ walletsReset: number; fundingSpentMinor: number }> {
    const fundingWalletId = await labFudingWalletId();
    const labWallets = await labOperationalWallets();
    const labWalletIds = labWallets.map((wallet) => wallet.id);
    const labUserList = [...LAB_USER_IDS];

    // 1) Release active holds on lab wallets.
    if (labWalletIds.length > 0) {
      const activeHolds = await database
        .select({ id: walletHolds.id })
        .from(walletHolds)
        .where(and(inArray(walletHolds.walletId, labWalletIds), eq(walletHolds.status, "active")));
      for (const hold of activeHolds) {
        try {
          await ledger.releaseHold(hold.id, adminUserId);
        } catch (error) {
          if (isLedgerError(error) && error.code === "LEDGER_HOLD_NOT_ACTIVE") continue;
          throw error;
        }
      }
      // 2) Delete lab-run artifacts (FK order: dispute events cascade from
      // disputes; refunds/disputes reference transfers with SET NULL).
      await database
        .delete(refunds)
        .where(
          and(inArray(refunds.requesterUserId, labUserList), like(refunds.idempotencyKey, "lab:%")),
        );
      await database
        .delete(disputes)
        .where(
          and(
            inArray(disputes.openedByUserId, labUserList),
            like(disputes.idempotencyKey, "lab:%"),
          ),
        );
      await database
        .delete(transfers)
        .where(
          and(
            orLabUsers(transfers.senderUserId, transfers.recipientUserId),
            like(transfers.idempotencyKey, "lab:%"),
          ),
        );
    }

    // 3) Rebalance each lab wallet to its known target.
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    let walletsReset = 0;
    let fundingSpentMinor = 0;
    for (const wallet of labWallets) {
      const ownerId = wallet.ownerUserId;
      if (!ownerId || !isLabUserId(ownerId)) continue;
      const target = LAB_TARGET_BALANCES_MINOR[ownerId as keyof typeof LAB_TARGET_BALANCES_MINOR];
      const fresh = await ledger.getBalance(wallet.id);
      const delta = target - fresh.balanceMinor;
      if (delta === 0) continue;
      if (delta > 0) {
        await ledger.postTransaction({
          kind: "lab",
          currency: LAB_CURRENCY,
          entries: [
            { walletId: fundingWalletId, amountMinor: -delta, currency: LAB_CURRENCY },
            { walletId: wallet.id, amountMinor: delta, currency: LAB_CURRENCY },
          ],
          idempotencyKey: `lab:reset:${stamp}:${ownerId}`,
          actorUserId: adminUserId,
          referenceType: "lab_reset",
          referenceId: ownerId,
          meta: { lab: true, targetMinor: target },
        });
        fundingSpentMinor += delta;
      } else {
        await ledger.postTransaction({
          kind: "lab",
          currency: LAB_CURRENCY,
          entries: [
            { walletId: wallet.id, amountMinor: delta, currency: LAB_CURRENCY },
            { walletId: fundingWalletId, amountMinor: -delta, currency: LAB_CURRENCY },
          ],
          idempotencyKey: `lab:reset:${stamp}:${ownerId}`,
          actorUserId: adminUserId,
          referenceType: "lab_reset",
          referenceId: ownerId,
          meta: { lab: true, targetMinor: target },
        });
      }
      walletsReset += 1;
    }
    return { walletsReset, fundingSpentMinor };
  }

  function orLabUsers(
    senderColumn: typeof transfers.senderUserId,
    recipientColumn: typeof transfers.recipientUserId,
  ) {
    return or(
      inArray(senderColumn, [...LAB_USER_IDS]),
      inArray(recipientColumn, [...LAB_USER_IDS]),
    );
  }

  async function ruleEnabledByCode(): Promise<Map<string, boolean>> {
    const rows = await database
      .select({ code: riskRules.code, enabled: riskRules.enabled })
      .from(riskRules);
    return new Map(rows.map((row) => [row.code, row.enabled]));
  }

  async function setRulesEnabled(codes: readonly string[], enabled: boolean): Promise<void> {
    if (codes.length === 0) return;
    await database
      .update(riskRules)
      .set({ enabled, updatedAt: now() })
      .where(inArray(riskRules.code, [...codes]));
  }

  async function effectiveDefenseEnabled(
    scenarioCode: string,
    enabledByCode: Map<string, boolean>,
  ): Promise<boolean> {
    const scenario = scenarioByCode(scenarioCode);
    if (!scenario || scenario.ruleCodes.length === 0) return true;
    return scenario.ruleCodes.every((code) => enabledByCode.get(code) === true);
  }

  async function getRunRow(runId: string): Promise<typeof labRuns.$inferSelect> {
    const [row] = await database.select().from(labRuns).where(eq(labRuns.id, runId)).limit(1);
    if (!row) throw new LabError("LAB_RUN_NOT_FOUND", "Lab run was not found");
    return row;
  }

  function assertRunAccess(actor: LabActor, row: typeof labRuns.$inferSelect): void {
    const isAdmin = actor.role === "admin" || actor.role === "superAdmin";
    if (!isAdmin && row.userId !== actor.userId) {
      throw new LabError("LAB_RUN_NOT_FOUND", "Lab run was not found");
    }
  }

  async function insertEvent(input: {
    runId: string;
    kind: string;
    actorUserId: string | null;
    message: string;
    meta: Record<string, string | number | boolean | null>;
  }): Promise<void> {
    await database.insert(labRunEvents).values({
      labRunId: input.runId,
      kind: input.kind,
      actorUserId: input.actorUserId,
      message: input.message,
      meta: input.meta,
    });
  }

  const service = {
    async listScenarios(actor: LabActor): Promise<{ items: LabScenarioRecord[] }> {
      requireActor(actor);
      return {
        items: LAB_SCENARIOS.map((scenario) => ({
          code: scenario.code,
          label: scenario.label,
          description: scenario.description,
          expectedDefense: scenario.expectedDefense,
        })),
      };
    },

    async resetSandbox(actor: LabActor, input: ResetLabInput = {}): Promise<ResetLabResult> {
      const admin = requireAdmin(actor);
      if (input.scenario !== undefined && !isLabScenarioCode(input.scenario)) {
        throw new LabError("LAB_INVALID_INPUT", "Scenario is invalid");
      }
      return await persistLab(async () => {
        const { walletsReset } = await resetSandboxInternal(admin.userId);
        await safeAudit({
          actorUserId: admin.userId,
          action: "lab.sandbox_reset",
          entityType: "lab_sandbox",
          meta: { walletsReset, scenario: input.scenario ?? "all" },
        });
        return { reset: true, walletsReset };
      });
    },

    async runScenario(actor: LabActor, input: RunScenarioInput): Promise<LabRunRecord> {
      const admin = requireAdmin(actor);
      const scenario = scenarioByCode(input.scenario);
      if (!scenario) {
        throw new LabError("LAB_SCENARIO_NOT_FOUND", "Lab scenario was not found");
      }
      const targetUserId = input.targetUserId ?? defaultTargetForScenario(scenario.code);
      if (!isLabUserId(targetUserId)) {
        throw new LabError("LAB_NOT_LAB_USER", "Lab runs only target dedicated lab users");
      }

      const enabledByCode = await persistLab(() => ruleEnabledByCode());
      const snapshot = new Map<string, boolean>();
      for (const code of scenario.ruleCodes) {
        snapshot.set(code, enabledByCode.get(code) ?? true);
      }
      const defenseEnabled =
        input.defenseEnabled ?? (await effectiveDefenseEnabled(scenario.code, enabledByCode));

      let runRow: typeof labRuns.$inferSelect | undefined;
      try {
        if (input.defenseEnabled !== undefined) {
          await persistLab(() =>
            setRulesEnabled(scenario.ruleCodes, input.defenseEnabled === true),
          );
        }
        runRow = await persistLab(async () => {
          const [row] = await database
            .insert(labRuns)
            .values({
              userId: admin.userId,
              scenario: scenario.code,
              status: "running",
              initiatedByUserId: admin.userId,
              targetUserId,
              config: { ...input.config },
              startedAt: now(),
            })
            .returning();
          return row!;
        });
        const runId = runRow.id;
        await insertEvent({
          runId,
          kind: "system",
          actorUserId: admin.userId,
          message: `Lab run started for scenario ${scenario.code} (defense ${defenseEnabled ? "ON" : "OFF"}).`,
          meta: { defenseEnabled, scenario: scenario.code },
        });

        const beforeReset = await ledger.getBalance(await labFudingWalletId());
        const { walletsReset, fundingSpentMinor } = await persistLab(() =>
          resetSandboxInternal(admin.userId),
        );
        await insertEvent({
          runId,
          kind: "system",
          actorUserId: admin.userId,
          message: `Sandbox reset: ${walletsReset} wallet(s) restored to known balances.`,
          meta: { walletsReset, fundingSpentMinor },
        });

        const execution = await runner.execute({
          scenario,
          runId,
          initiatedByUserId: admin.userId,
          defenseEnabled,
          recordStep: async (step) => {
            await insertEvent({
              runId,
              kind: "step",
              actorUserId: step.actorUserId,
              message: step.message,
              meta: {
                stepIndex: step.index,
                stepKind: step.kind,
                decision: step.decision,
                amountMinor: step.amountMinor,
                currency: step.currency,
                ruleCode: step.ruleCode,
                score: step.score,
                defenseLayer: step.defenseLayer ?? null,
                defenseLayers: (step.defenseLayers ?? []).join(",") || null,
                defenseWarnings: (step.defenseWarnings ?? []).join(",") || null,
                defenseCodes: (step.defenseCodes ?? []).join(",") || null,
              },
            });
          },
        });

        const afterRun = await ledger.getBalance(await labFudingWalletId());
        const labFundingDeltaMinor = afterRun.balanceMinor - beforeReset.balanceMinor;
        const outcome: Record<string, string | number | boolean | null> = {
          verdict: execution.verdict.verdict,
          stoppedBy: execution.verdict.stoppedBy,
          stoppedByLayer: execution.verdict.stoppedByLayer,
          layersFired: execution.verdict.layersFired.join(","),
          drainedMinor: execution.drainedMinor,
          fundingSpentMinor,
          labFundingDeltaMinor,
          allowedCount: execution.verdict.allowedCount,
          heldCount: execution.verdict.heldCount,
          blockedCount: execution.verdict.blockedCount,
          challengedCount: execution.verdict.challengedCount,
          defenseEnabled,
        };

        await insertEvent({
          runId,
          kind: "verdict",
          actorUserId: admin.userId,
          message:
            execution.verdict.verdict === "stopped"
              ? `Verdict: attack STOPPED by ${execution.verdict.stoppedBy ?? scenario.expectedDefense} (layer ${execution.verdict.stoppedByLayer ?? "unattributed"}).`
              : execution.verdict.verdict === "succeeded"
                ? "Verdict: attack SUCCEEDED — defenses did not stop it."
                : "Verdict: legitimate traffic allowed as expected.",
          meta: {
            verdict: execution.verdict.verdict,
            stoppedBy: execution.verdict.stoppedBy,
            stoppedByLayer: execution.verdict.stoppedByLayer,
            layersFired: execution.verdict.layersFired.join(","),
            drainedMinor: execution.drainedMinor,
          },
        });

        const [updated] = await database
          .update(labRuns)
          .set({
            status: "completed",
            outcome,
            defenseSummary: {
              defenseEnabled,
              rules: scenario.ruleCodes.join(","),
              restored: input.defenseEnabled !== undefined,
              expectedDefense: scenario.expectedDefense,
            },
            completedAt: now(),
          })
          .where(eq(labRuns.id, runId))
          .returning();
        await safeAudit({
          actorUserId: admin.userId,
          action: "lab.run_completed",
          entityType: "lab_run",
          entityId: runId,
          meta: { scenario: scenario.code, verdict: execution.verdict.verdict },
        });
        return toRunRecord(updated!);
      } catch (error) {
        if (runRow) {
          try {
            await database
              .update(labRuns)
              .set({
                status: "failed",
                outcome: {
                  verdict: "error",
                  error: error instanceof Error ? error.message : "unknown",
                },
                completedAt: now(),
              })
              .where(eq(labRuns.id, runRow.id));
            await insertEvent({
              runId: runRow.id,
              kind: "system",
              actorUserId: admin.userId,
              message: `Lab run failed: ${error instanceof Error ? error.message : "unknown error"}`,
              meta: { verdict: "error" },
            }).catch(() => undefined);
          } catch {
            // Best-effort failure bookkeeping.
          }
        }
        throw error;
      } finally {
        if (input.defenseEnabled !== undefined) {
          // Restore the pre-run rule state so concurrent demo/test runs
          // never leak a disabled defense.
          for (const [code, enabled] of snapshot) {
            await database
              .update(riskRules)
              .set({ enabled, updatedAt: now() })
              .where(eq(riskRules.code, code))
              .catch(() => undefined);
          }
        }
      }
    },

    /**
     * QR adversarial drill: records a `lab_runs` row and one step per QR
     * scenario in `lab_run_events`, executed by the pure validator with the
     * defense profile on or off. No money moves and no sandbox reset is needed.
     */
    async runQrAdversarial(
      actor: LabActor,
      input: { defenseEnabled?: boolean } = {},
    ): Promise<LabRunRecord> {
      const admin = requireAdmin(actor);
      const defenseEnabled = input.defenseEnabled ?? true;
      return await persistLab(async () => {
        const [runRow] = await database
          .insert(labRuns)
          .values({
            userId: admin.userId,
            scenario: QR_ADVERSARIAL_LAB_SCENARIO,
            status: "running",
            initiatedByUserId: admin.userId,
            targetUserId: null,
            config: { defenseEnabled },
            startedAt: now(),
          })
          .returning();
        const runId = runRow!.id;
        await insertEvent({
          runId,
          kind: "system",
          actorUserId: admin.userId,
          message: `QR adversarial drill started (defense ${defenseEnabled ? "ON" : "OFF"}).`,
          meta: { defenseEnabled },
        });
        const execution = await runner.executeQrLibrary({
          defenseEnabled,
          recordStep: async (step) => {
            await insertEvent({
              runId,
              kind: "step",
              actorUserId: step.actorUserId,
              message: step.message,
              meta: {
                stepIndex: step.index,
                stepKind: step.kind,
                decision: step.decision,
                amountMinor: step.amountMinor,
                currency: step.currency,
                ruleCode: step.ruleCode,
                score: step.score,
                defenseLayer: step.defenseLayer ?? null,
                defenseLayers: (step.defenseLayers ?? []).join(",") || null,
                defenseWarnings: (step.defenseWarnings ?? []).join(",") || null,
                defenseCodes: (step.defenseCodes ?? []).join(",") || null,
              },
            });
          },
        });
        const outcome: Record<string, string | number | boolean | null> = {
          verdict: execution.verdict.verdict,
          stoppedBy: execution.verdict.stoppedBy,
          stoppedByLayer: execution.verdict.stoppedByLayer,
          layersFired: execution.verdict.layersFired.join(","),
          drainedMinor: 0,
          allowedCount: execution.verdict.allowedCount,
          heldCount: execution.verdict.heldCount,
          blockedCount: execution.verdict.blockedCount,
          challengedCount: execution.verdict.challengedCount,
          defenseEnabled,
        };
        await insertEvent({
          runId,
          kind: "verdict",
          actorUserId: admin.userId,
          message:
            execution.verdict.verdict === "stopped"
              ? `Verdict: QR attacks STOPPED (${execution.verdict.blockedCount} blocked, ${execution.verdict.allowedCount} warned) across ${execution.verdict.layersFired.length} defense layer(s): ${execution.verdict.layersFired.join(", ")}.`
              : `Verdict: QR attacks SUCCEEDED undefended (${execution.verdict.allowedCount} allowed).`,
          meta: {
            verdict: execution.verdict.verdict,
            defenseEnabled,
            layersFired: execution.verdict.layersFired.join(","),
          },
        });
        const [updated] = await database
          .update(labRuns)
          .set({
            status: "completed",
            outcome,
            defenseSummary: {
              defenseEnabled,
              rules: "",
              restored: false,
              expectedDefense: QR_ADVERSARIAL_LAB.expectedDefense,
            },
            completedAt: now(),
          })
          .where(eq(labRuns.id, runId))
          .returning();
        await safeAudit({
          actorUserId: admin.userId,
          action: "lab.qr_adversarial_completed",
          entityType: "lab_run",
          entityId: runId,
          meta: { verdict: execution.verdict.verdict, defenseEnabled },
        });
        return toRunRecord(updated!);
      });
    },

    async listRuns(
      actor: LabActor,
      input: ListRunsInput = {},
    ): Promise<{ items: LabRunRecord[]; nextCursor: string | null }> {
      const checked = requireActor(actor);
      if (input.scenario !== undefined && !isLabScenarioCode(input.scenario)) {
        throw new LabError("LAB_INVALID_INPUT", "Scenario is invalid");
      }
      return await persistLab(async () => {
        const isAdmin = checked.role === "admin" || checked.role === "superAdmin";
        const limit = clampLimit(input.limit);
        const cursor = decodeCursor(input.cursor);
        const conditions = [];
        if (!isAdmin) conditions.push(eq(labRuns.userId, checked.userId));
        if (input.scenario) conditions.push(eq(labRuns.scenario, input.scenario));
        if (input.status) conditions.push(eq(labRuns.status, input.status.trim()));
        if (cursor) {
          conditions.push(
            sql`(${labRuns.createdAt}, ${labRuns.id}) < (${cursor.createdAt}, ${cursor.id})`,
          );
        }
        const rows = await database
          .select()
          .from(labRuns)
          .where(conditions.length ? and(...conditions) : undefined)
          .orderBy(desc(labRuns.createdAt), desc(labRuns.id))
          .limit(limit + 1);
        const items = rows.slice(0, limit).map(toRunRecord);
        const last = items.at(-1);
        return {
          items,
          nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
        };
      });
    },

    async getRun(actor: LabActor, input: { runId: string }): Promise<LabRunRecord> {
      const checked = requireActor(actor);
      return await persistLab(async () => {
        const row = await getRunRow(input.runId);
        assertRunAccess(checked, row);
        return toRunRecord(row);
      });
    },

    async listRunEvents(
      actor: LabActor,
      input: ListRunEventsInput,
    ): Promise<{ items: LabRunEventRecord[]; nextCursor: string | null }> {
      const checked = requireActor(actor);
      return await persistLab(async () => {
        const row = await getRunRow(input.runId);
        assertRunAccess(checked, row);
        const limit = clampLimit(input.limit);
        const cursor = decodeCursor(input.cursor);
        const conditions = [eq(labRunEvents.labRunId, input.runId)];
        if (cursor) {
          conditions.push(
            sql`(${labRunEvents.createdAt}, ${labRunEvents.id}) > (${cursor.createdAt}, ${cursor.id})`,
          );
        }
        const rows = await database
          .select()
          .from(labRunEvents)
          .where(and(...conditions))
          .orderBy(asc(labRunEvents.createdAt), asc(labRunEvents.id))
          .limit(limit + 1);
        const items = rows.slice(0, limit).map(toEventRecord);
        const last = items.at(-1);
        return {
          items,
          nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
        };
      });
    },

    async getDefenses(
      actor: LabActor,
      input: GetDefensesInput = {},
    ): Promise<{ items: LabDefenseRecord[] }> {
      requireActor(actor);
      return await persistLab(async () => {
        const enabledByCode = await ruleEnabledByCode();
        const settings = await database
          .select()
          .from(labDefenseSettings)
          .where(eq(labDefenseSettings.userId, actor.userId));
        const byScenario = new Map(settings.map((row) => [row.scenario, row]));
        const scenarios = input.scenario
          ? LAB_SCENARIOS.filter((scenario) => scenario.code === input.scenario)
          : LAB_SCENARIOS;
        return {
          items: scenarios.map((scenario) => {
            const setting = byScenario.get(scenario.code);
            const effective = setting
              ? setting.defenseEnabled
              : scenario.ruleCodes.length === 0
                ? true
                : scenario.ruleCodes.every((code) => enabledByCode.get(code) === true);
            return {
              scenario: scenario.code,
              defenseEnabled: effective,
              challengeThreshold: setting?.challengeThreshold ?? null,
              holdThreshold: setting?.holdThreshold ?? null,
            };
          }),
        };
      });
    },

    async updateDefenses(actor: LabActor, input: UpdateDefensesInput): Promise<LabDefenseRecord> {
      const admin = requireAdmin(actor);
      const scenario = scenarioByCode(input.scenario);
      if (!scenario) {
        throw new LabError("LAB_SCENARIO_NOT_FOUND", "Lab scenario was not found");
      }
      return await persistLab(async () => {
        const [existing] = await database
          .select()
          .from(labDefenseSettings)
          .where(
            and(
              eq(labDefenseSettings.userId, admin.userId),
              eq(labDefenseSettings.scenario, scenario.code),
            ),
          )
          .limit(1);
        const nextEnabled = input.defenseEnabled ?? existing?.defenseEnabled ?? true;
        const challengeThreshold =
          input.challengeThreshold !== undefined
            ? input.challengeThreshold
            : (existing?.challengeThreshold ?? null);
        const holdThreshold =
          input.holdThreshold !== undefined
            ? input.holdThreshold
            : (existing?.holdThreshold ?? null);
        const config = { ...existing?.config, ...input.config };
        let row: typeof labDefenseSettings.$inferSelect;
        if (existing) {
          const [updated] = await database
            .update(labDefenseSettings)
            .set({
              defenseEnabled: nextEnabled,
              challengeThreshold,
              holdThreshold,
              config,
              updatedAt: now(),
            })
            .where(eq(labDefenseSettings.id, existing.id))
            .returning();
          row = updated!;
        } else {
          const [inserted] = await database
            .insert(labDefenseSettings)
            .values({
              userId: admin.userId,
              scenario: scenario.code,
              defenseEnabled: nextEnabled,
              challengeThreshold,
              holdThreshold,
              config,
            })
            .returning();
          row = inserted!;
        }
        if (input.defenseEnabled !== undefined) {
          await setRulesEnabled(scenario.ruleCodes, input.defenseEnabled);
        }
        await safeAudit({
          actorUserId: admin.userId,
          action: "lab.defense_updated",
          entityType: "lab_defense_setting",
          entityId: row.id,
          meta: { scenario: scenario.code, defenseEnabled: nextEnabled },
        });
        return {
          scenario: row.scenario,
          defenseEnabled: row.defenseEnabled,
          challengeThreshold: row.challengeThreshold,
          holdThreshold: row.holdThreshold,
        };
      });
    },
  };

  return service;
}

export type LabService = ReturnType<typeof createLabService>;
