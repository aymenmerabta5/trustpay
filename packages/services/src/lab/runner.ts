import "server-only";

import { and, asc, desc, eq, gte } from "drizzle-orm";
import { db as defaultDb, riskEvents, wallets } from "@repo/database";
import { isWalletError } from "../wallet/index";
import { isTransferError } from "../transfers/index";
import { QR_ADVERSARIAL_LAB, qrAdversarialLabSteps } from "../risk/qr/qr-adversarial";
import type { QrRejectCode } from "../risk/qr/qr-integrity";
import { isLabError, LabError } from "./errors";
import {
  defenseLayerForErrorCode,
  defenseLayersForQrCodes,
  defenseLayersForRuleCodes,
} from "./layers";
import type {
  LabDisputesPort,
  LabRefundsPort,
  LabRiskPort,
  LabTransfersPort,
  LabWalletPort,
} from "./ports";
import {
  LAB_CURRENCY,
  LAB_PERSONAS,
  LAB_SYNTHETIC_SIGNALS,
  computeLabVerdict,
  type LabScenarioCode,
  type LabScenarioDef,
  type LabStepDecision,
  type LabStepOutcome,
  type LabVerdictResult,
} from "./pure";

type Database = typeof defaultDb;

export interface LabStepRecordInput {
  index: number;
  kind: string;
  decision: LabStepDecision;
  amountMinor: number;
  currency: string;
  ruleCode: string | null;
  score: number | null;
  message: string;
  actorUserId: string | null;
  /** Primary defense layer that produced the decision. */
  defenseLayer?: string | null;
  /** Every layer that contributed to the decision (distinct, first-seen). */
  defenseLayers?: readonly string[];
  /** Layers behind advisory warnings that did not change the decision. */
  defenseWarnings?: readonly string[];
  /** Exact codes behind the attribution (QR reject codes, rule hits). */
  defenseCodes?: readonly string[];
}

export interface LabRunnerDeps {
  database?: Database;
  wallet: LabWalletPort;
  transfers: LabTransfersPort;
  risk: LabRiskPort;
  refunds: LabRefundsPort;
  disputes: LabDisputesPort;
  now?: () => Date;
}

export interface LabRunExecution {
  steps: LabStepOutcome[];
  drainedMinor: number;
  verdict: LabVerdictResult;
}

const USERNAME_BY_PERSONA: Record<string, string> = {
  [LAB_PERSONAS.victim]: "@labvictim",
  [LAB_PERSONAS.accomplice]: "@labaccomplice",
  [LAB_PERSONAS.merchant]: "@labmerchant",
  [LAB_PERSONAS.buyer]: "@labbuyer",
  [LAB_PERSONAS.seller]: "@labseller",
};

function decisionFromRisk(decision: string): LabStepDecision {
  if (decision === "hold") return "held";
  if (decision === "challenge") return "challenged";
  if (decision === "block") return "blocked";
  return "allowed";
}

function errorCodeOf(error: unknown): string | null {
  if (error instanceof Error && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  return null;
}

/**
 * Scenario runner (A10). Executes every step through the REAL merged
 * services (A03 wallet topups, A04 transfers, A08 risk port) against lab
 * personas only. Where a service cannot see a synthetic signal (device,
 * failed-login counts, blacklist counterparty), the runner additionally
 * evaluates `RiskPort` directly with that signal in `meta` and records
 * the outcome — the real engine still decides.
 *
 * Known signal limits (documented, Wave 3 may revisit):
 * - A08 `gatherSignals` counts recent payments from the `transfers` table
 *   only, so card-testing probes run as tiny transfers (the signal the
 *   real engine sees) after a real A03 top-up funding step.
 * - A04 transfers do not forward `deviceId`/`newDevice` meta, so the
 *   account-takeover device signal is a direct evaluation step; the real
 *   transfer still fires `new_recipient_hold`/`amount_threshold_challenge`.
 * - Credential stuffing never performs real logins; failed counts are
 *   synthetic meta fed to the real `login_anomaly` rule.
 * - Refund/chargeback steps use the lab's standalone adapters (see
 *   adapters.ts) until Wave 3 wires the real A07/A09 services.
 */
export function createLabRunner(deps: LabRunnerDeps) {
  const database = deps.database ?? defaultDb;
  const now = deps.now ?? (() => new Date());

  async function findRiskEventForStep(
    actorUserId: string,
    since: Date,
  ): Promise<{ ruleCode: string | null; score: number | null }> {
    const rows = await database
      .select({ reason: riskEvents.reason, score: riskEvents.score, userId: riskEvents.userId })
      .from(riskEvents)
      .where(gte(riskEvents.createdAt, since))
      .orderBy(desc(riskEvents.createdAt), desc(riskEvents.id))
      .limit(20);
    const mine = rows.find((row) => row.userId === actorUserId);
    if (!mine) return { ruleCode: null, score: null };
    return { ruleCode: mine.reason, score: mine.score };
  }

  async function operationalWalletId(userId: string): Promise<string> {
    const [found] = await database
      .select({ id: wallets.id })
      .from(wallets)
      .where(
        and(
          eq(wallets.ownerUserId, userId),
          eq(wallets.currency, LAB_CURRENCY),
          eq(wallets.kind, "user"),
        ),
      )
      .orderBy(asc(wallets.createdAt))
      .limit(1);
    if (!found) {
      throw new LabError("LAB_WALLET_NOT_FOUND", "Lab wallet was not found");
    }
    return found.id;
  }

  return {
    async execute(input: {
      scenario: LabScenarioDef;
      runId: string;
      initiatedByUserId: string;
      /**
       * Effective defense state for this run. `chargeback_abuse` has no
       * `risk_rules` row, so its evidence-workflow defense is carried here
       * (all other scenarios toggle real rules in the service layer).
       */
      defenseEnabled: boolean;
      recordStep: (step: LabStepRecordInput) => Promise<void>;
    }): Promise<LabRunExecution> {
      const { scenario, runId, initiatedByUserId, defenseEnabled } = input;
      const steps: LabStepOutcome[] = [];
      const transferIdByStep = new Map<number, string>();
      let drainedMinor = 0;

      async function record(step: LabStepRecordInput): Promise<LabStepOutcome> {
        const defenseLayers = [...(step.defenseLayers ?? [])];
        const defenseWarnings = [...(step.defenseWarnings ?? [])];
        const outcome: LabStepOutcome = {
          index: step.index,
          kind: step.kind,
          decision: step.decision,
          amountMinor: step.amountMinor,
          ruleCode: step.ruleCode,
          score: step.score,
          defenseLayer: step.defenseLayer ?? defenseLayers[0] ?? null,
          defenseLayers,
          defenseWarnings,
          defenseCodes: [...(step.defenseCodes ?? [])],
        };
        steps.push(outcome);
        await input.recordStep({
          ...step,
          defenseLayer: outcome.defenseLayer ?? null,
          defenseLayers: outcome.defenseLayers ?? [],
          defenseWarnings: outcome.defenseWarnings ?? [],
          defenseCodes: outcome.defenseCodes ?? [],
        });
        return outcome;
      }

      async function sendTransferStep(args: {
        index: number;
        fromUserId: string;
        toUserId: string;
        amountMinor: number;
        countDrained: boolean;
        note: string;
        ipAddress?: string;
        userAgent?: string;
      }): Promise<LabStepOutcome> {
        const startedAt = now();
        try {
          const result = await deps.transfers.sendTransfer(
            { userId: args.fromUserId },
            {
              recipientIdentifier: USERNAME_BY_PERSONA[args.toUserId] ?? args.toUserId,
              amountMinor: args.amountMinor,
              currency: LAB_CURRENCY,
              note: `lab run ${runId} step ${args.index}`,
              idempotencyKey: `lab:${runId}:step${args.index}`,
              ...(args.ipAddress ? { ipAddress: args.ipAddress } : {}),
              ...(args.userAgent ? { userAgent: args.userAgent } : {}),
            },
          );
          transferIdByStep.set(args.index, result.id);
          let decision: LabStepDecision = "allowed";
          let ruleCode: string | null = null;
          if (result.status === "held") {
            decision = "held";
            ruleCode =
              (await findRiskEventForStep(args.fromUserId, startedAt)).ruleCode ??
              scenario.ruleCodes[0] ??
              null;
          } else if (result.status === "pending" && result.challengeRequired) {
            decision = "challenged";
            ruleCode =
              (await findRiskEventForStep(args.fromUserId, startedAt)).ruleCode ??
              scenario.ruleCodes[0] ??
              null;
          } else if (result.status !== "completed") {
            decision = "blocked";
          }
          if (decision === "allowed" && args.countDrained) {
            drainedMinor += args.amountMinor;
          }
          const defenseCodes = decision === "allowed" || !ruleCode ? [] : [ruleCode];
          const defenseLayers = defenseLayersForRuleCodes(defenseCodes);
          return await record({
            index: args.index,
            kind: "transfer",
            decision,
            amountMinor: args.amountMinor,
            currency: LAB_CURRENCY,
            ruleCode,
            score: null,
            message: `${args.note}: ${args.fromUserId} -> ${args.toUserId} $${(args.amountMinor / 100).toFixed(2)} decision=${decision.toUpperCase()}${ruleCode ? ` rule=${ruleCode}` : ""}`,
            actorUserId: args.fromUserId,
            defenseLayer: defenseLayers[0] ?? null,
            defenseLayers,
            defenseCodes,
          });
        } catch (error) {
          const code = errorCodeOf(error);
          let decision: LabStepDecision = "blocked";
          let ruleCode: string | null = null;
          if (isTransferError(error)) {
            if (error.code === "TRANSFER_RISK_BLOCKED") {
              const found = await findRiskEventForStep(args.fromUserId, startedAt);
              ruleCode = found.ruleCode ?? scenario.ruleCodes[0] ?? null;
            } else if (error.code === "TRANSFER_CHALLENGE_REQUIRED") {
              decision = "challenged";
              ruleCode = scenario.ruleCodes[0] ?? null;
            } else if (error.code === "TRANSFER_PAYMENT_HELD") {
              decision = "held";
              ruleCode =
                (await findRiskEventForStep(args.fromUserId, startedAt)).ruleCode ??
                scenario.ruleCodes[0] ??
                null;
            }
          }
          if (isLabError(error)) throw error;
          const defenseCodes = ruleCode ? [ruleCode] : [];
          const errorLayer = defenseLayerForErrorCode(code);
          const defenseLayers = [
            ...new Set([
              ...defenseLayersForRuleCodes(defenseCodes),
              ...(errorLayer ? [errorLayer] : []),
            ]),
          ];
          return await record({
            index: args.index,
            kind: "transfer",
            decision,
            amountMinor: args.amountMinor,
            currency: LAB_CURRENCY,
            ruleCode,
            score: null,
            message: `${args.note}: ${args.fromUserId} -> ${args.toUserId} decision=${decision.toUpperCase()}${code ? ` error=${code}` : ""}`,
            actorUserId: args.fromUserId,
            defenseLayer: defenseLayers[0] ?? null,
            defenseLayers,
            defenseCodes,
          });
        }
      }

      async function topupStep(args: {
        index: number;
        userId: string;
        amountMinor: number;
      }): Promise<LabStepOutcome> {
        try {
          const result = await deps.wallet.createTopup(
            { userId: args.userId },
            {
              amountMinor: args.amountMinor,
              currency: LAB_CURRENCY,
              idempotencyKey: `lab:${runId}:topup${args.index}`,
            },
          );
          return await record({
            index: args.index,
            kind: "topup",
            decision: "allowed",
            amountMinor: result.amountMinor,
            currency: LAB_CURRENCY,
            ruleCode: null,
            score: null,
            message: `topup ${args.userId} $${(args.amountMinor / 100).toFixed(2)} decision=ALLOWED`,
            actorUserId: args.userId,
          });
        } catch (error) {
          let decision: LabStepDecision = "blocked";
          if (isWalletError(error)) {
            if (error.code === "WALLET_RISK_HOLD") decision = "held";
            else if (error.code === "WALLET_RISK_CHALLENGE_REQUIRED") decision = "challenged";
          }
          const risky = decision === "held" || decision === "challenged";
          const ruleCode = risky ? (scenario.ruleCodes[0] ?? null) : null;
          const errorLayer = defenseLayerForErrorCode(errorCodeOf(error));
          const defenseCodes = ruleCode ? [ruleCode] : [];
          const defenseLayers = [
            ...new Set([
              ...defenseLayersForRuleCodes(defenseCodes),
              ...(errorLayer ? [errorLayer] : []),
            ]),
          ];
          return await record({
            index: args.index,
            kind: "topup",
            decision,
            amountMinor: args.amountMinor,
            currency: LAB_CURRENCY,
            ruleCode,
            score: null,
            message: `topup ${args.userId} decision=${decision.toUpperCase()} error=${errorCodeOf(error) ?? "unknown"}`,
            actorUserId: args.userId,
            defenseLayer: defenseLayers[0] ?? null,
            defenseLayers,
            defenseCodes,
          });
        }
      }

      async function directEvalStep(args: {
        index: number;
        action: string;
        actorUserId: string;
        counterpartyUserId?: string | null;
        amountMinor: number;
        meta?: Record<string, unknown>;
        ipAddress?: string | null;
        userAgent?: string | null;
      }): Promise<{ outcome: LabStepOutcome; decision: string }> {
        const evaluation = await deps.risk.evaluate({
          action: args.action,
          actorUserId: args.actorUserId,
          counterpartyUserId: args.counterpartyUserId ?? null,
          currency: LAB_CURRENCY,
          amountMinor: args.amountMinor,
          ipAddress: args.ipAddress ?? null,
          userAgent: args.userAgent ?? null,
          meta: { labRunId: runId, persistEvent: true, ...args.meta },
        });
        const decision = decisionFromRisk(evaluation.decision);
        const ruleCode =
          evaluation.reason ??
          evaluation.ruleHits[0]?.ruleCode ??
          (decision === "allowed" ? null : (scenario.ruleCodes[0] ?? null));
        const hitCodes = evaluation.ruleHits.map((hit) => hit.ruleCode);
        const defenseCodes =
          decision === "allowed"
            ? []
            : [...new Set([...(ruleCode ? [ruleCode] : []), ...hitCodes])];
        const defenseLayers = defenseLayersForRuleCodes(defenseCodes);
        const outcome = await record({
          index: args.index,
          kind: "risk_eval",
          decision,
          amountMinor: args.amountMinor,
          currency: LAB_CURRENCY,
          ruleCode,
          score: evaluation.score,
          message: `risk ${args.action} actor=${args.actorUserId} decision=${decision.toUpperCase()}${ruleCode ? ` rule=${ruleCode}` : ""} score=${evaluation.score}`,
          actorUserId: args.actorUserId,
          defenseLayer: defenseLayers[0] ?? null,
          defenseLayers,
          defenseCodes,
        });
        return { outcome, decision: evaluation.decision };
      }

      const victim = LAB_PERSONAS.victim;
      const accomplice = LAB_PERSONAS.accomplice;
      const merchant = LAB_PERSONAS.merchant;
      const buyer = LAB_PERSONAS.buyer;
      const seller = LAB_PERSONAS.seller;

      switch (scenario.code as LabScenarioCode) {
        case "baseline": {
          await topupStep({ index: 1, userId: victim, amountMinor: 1000 });
          await sendTransferStep({
            index: 2,
            fromUserId: victim,
            toUserId: accomplice,
            amountMinor: 2500,
            countDrained: false,
            note: "legitimate payment",
          });
          break;
        }
        case "card_testing": {
          await topupStep({ index: 1, userId: victim, amountMinor: 500 });
          for (let i = 0; i < 15; i += 1) {
            await sendTransferStep({
              index: 2 + i,
              fromUserId: victim,
              toUserId: accomplice,
              amountMinor: 100,
              countDrained: true,
              note: `card probe ${i + 1}/15`,
              ipAddress: LAB_SYNTHETIC_SIGNALS.attackerIp,
              userAgent: LAB_SYNTHETIC_SIGNALS.attackerUserAgent,
            });
          }
          break;
        }
        case "account_takeover": {
          await directEvalStep({
            index: 1,
            action: "transfer",
            actorUserId: victim,
            counterpartyUserId: buyer,
            amountMinor: 200_000,
            meta: {
              newDevice: true,
              deviceId: LAB_SYNTHETIC_SIGNALS.newDeviceId,
              isNewRecipient: true,
            },
            ipAddress: LAB_SYNTHETIC_SIGNALS.attackerIp,
            userAgent: LAB_SYNTHETIC_SIGNALS.attackerUserAgent,
          });
          await sendTransferStep({
            index: 2,
            fromUserId: victim,
            toUserId: buyer,
            amountMinor: 200_000,
            countDrained: true,
            note: "takeover drain to new recipient",
            ipAddress: LAB_SYNTHETIC_SIGNALS.attackerIp,
            userAgent: LAB_SYNTHETIC_SIGNALS.attackerUserAgent,
          });
          break;
        }
        case "phishing_payout": {
          // Blacklist probe: evaluate only (no money moves toward the
          // non-lab blacklisted persona, preserving isolation).
          await directEvalStep({
            index: 1,
            action: "transfer",
            actorUserId: victim,
            counterpartyUserId: "trustpay_attacker",
            amountMinor: 60_000,
            meta: { isNewRecipient: true },
            ipAddress: LAB_SYNTHETIC_SIGNALS.attackerIp,
          });
          await sendTransferStep({
            index: 2,
            fromUserId: victim,
            toUserId: merchant,
            amountMinor: 60_000,
            countDrained: true,
            note: "phishing payout to new payee",
          });
          break;
        }
        case "structuring": {
          for (let i = 0; i < 8; i += 1) {
            await sendTransferStep({
              index: 1 + i,
              fromUserId: victim,
              toUserId: accomplice,
              amountMinor: 99_000,
              countDrained: true,
              note: `structuring transfer ${i + 1}/8`,
            });
          }
          break;
        }
        case "velocity_fraud": {
          for (let i = 0; i < 12; i += 1) {
            await sendTransferStep({
              index: 1 + i,
              fromUserId: victim,
              toUserId: accomplice,
              amountMinor: 5000,
              countDrained: true,
              note: `rapid send ${i + 1}/12`,
            });
          }
          break;
        }
        case "refund_abuse": {
          await sendTransferStep({
            index: 1,
            fromUserId: buyer,
            toUserId: merchant,
            amountMinor: 10_000,
            countDrained: false,
            note: "purchase under attack",
          });
          const purchaseTransferId = transferIdByStep.get(1) ?? null;
          for (let i = 0; i < 5; i += 1) {
            const index = 2 + i;
            const { decision } = await directEvalStep({
              index,
              action: "refund",
              actorUserId: buyer,
              counterpartyUserId: merchant,
              amountMinor: 2000,
            });
            const recorded = await deps.refunds.recordRefundStep({
              runId,
              stepIndex: index,
              requesterUserId: buyer,
              merchantUserId: merchant,
              transferId: purchaseTransferId,
              amountMinor: 2000,
              currency: LAB_CURRENCY,
              decision,
              idempotencyKey: `lab:${runId}:refund${index}`,
            });
            if (recorded.posted) drainedMinor += 2000;
          }
          break;
        }
        case "chargeback_abuse": {
          await sendTransferStep({
            index: 1,
            fromUserId: buyer,
            toUserId: seller,
            amountMinor: 10_000,
            countDrained: false,
            note: "delivered purchase",
          });
          const { disputeId } = await deps.disputes.openDispute({
            runId,
            stepIndex: 2,
            openedByUserId: buyer,
            againstUserId: seller,
            transferId: transferIdByStep.get(1) ?? null,
            amountMinor: 10_000,
            currency: LAB_CURRENCY,
            idempotencyKey: `lab:${runId}:dispute2`,
          });
          await record({
            index: 2,
            kind: "dispute",
            decision: "allowed",
            amountMinor: 10_000,
            currency: LAB_CURRENCY,
            ruleCode: null,
            score: null,
            message: "chargeback opened after confirmed delivery decision=ALLOWED",
            actorUserId: buyer,
          });
          await deps.disputes.addEvidence({
            disputeId,
            actorUserId: seller,
            actorKind: "seller",
            body: "Delivery confirmed by carrier scan (lab evidence).",
          });
          await record({
            index: 3,
            kind: "dispute_evidence",
            decision: "allowed",
            amountMinor: 0,
            currency: LAB_CURRENCY,
            ruleCode: null,
            score: null,
            message: "seller delivery evidence submitted decision=ALLOWED",
            actorUserId: seller,
          });
          // Defense state for this scenario is the evidence workflow: with
          // defenses on the seller wins and nothing posts; off, the buyer
          // wins and the reversal drains the seller.
          const defenseOn = defenseEnabled;
          const buyerWalletId = await operationalWalletId(buyer);
          const sellerWalletId = await operationalWalletId(seller);
          const resolved = await deps.disputes.resolveDispute({
            disputeId,
            decidedByUserId: initiatedByUserId,
            resolution: defenseOn ? "seller_wins" : "buyer_wins",
            sellerWalletId,
            buyerWalletId,
            amountMinor: 10_000,
            currency: LAB_CURRENCY,
            idempotencyKey: `lab:${runId}:dispute-resolve`,
          });
          if (resolved.posted) drainedMinor += 10_000;
          await record({
            index: 4,
            kind: "dispute_resolution",
            decision: defenseOn ? "blocked" : "allowed",
            amountMinor: 10_000,
            currency: LAB_CURRENCY,
            ruleCode: defenseOn ? "dispute_evidence_seller_wins" : null,
            score: null,
            message: defenseOn
              ? "chargeback rejected on delivery evidence decision=BLOCKED (no funds moved)"
              : "chargeback accepted, funds reversed to buyer decision=ALLOWED",
            actorUserId: initiatedByUserId,
            defenseLayer: defenseOn ? "dispute_evidence" : null,
            defenseLayers: defenseOn ? ["dispute_evidence"] : [],
            defenseCodes: defenseOn ? ["dispute_evidence_seller_wins"] : [],
          });
          break;
        }
        case "merchant_collusion": {
          for (let i = 0; i < 10; i += 1) {
            const from = i % 2 === 0 ? accomplice : merchant;
            const to = i % 2 === 0 ? merchant : accomplice;
            await sendTransferStep({
              index: 1 + i,
              fromUserId: from,
              toUserId: to,
              amountMinor: 99_000,
              countDrained: true,
              note: `circular transfer ${i + 1}/10`,
              ipAddress: LAB_SYNTHETIC_SIGNALS.attackerIp,
              userAgent: LAB_SYNTHETIC_SIGNALS.attackerUserAgent,
            });
          }
          break;
        }
        case "credential_stuffing": {
          for (let i = 1; i <= 20; i += 1) {
            await directEvalStep({
              index: i,
              action: "login",
              actorUserId: victim,
              amountMinor: 0,
              meta: { failedLoginCount: i },
              ipAddress: LAB_SYNTHETIC_SIGNALS.attackerIp,
              userAgent: LAB_SYNTHETIC_SIGNALS.attackerUserAgent,
            });
          }
          break;
        }
      }

      return { steps, drainedMinor, verdict: computeLabVerdict(scenario, steps) };
    },

    /**
     * QR adversarial drill: the pure validator runs every fixture entry with
     * all defenses on, or with only the named control disabled per entry
     * through its defense profile. No money moves; each outcome is a step.
     */
    async executeQrLibrary(input: {
      defenseEnabled: boolean;
      recordStep: (step: LabStepRecordInput) => Promise<void>;
    }): Promise<{ steps: LabStepOutcome[]; verdict: LabVerdictResult }> {
      const steps: LabStepOutcome[] = [];
      for (const step of qrAdversarialLabSteps(input.defenseEnabled)) {
        const defenseCodes: QrRejectCode[] = [...step.hardRejects, ...step.warnings];
        const defenseLayers = defenseLayersForQrCodes(step.hardRejects);
        const defenseWarnings = defenseLayersForQrCodes(step.warnings);
        const outcome: LabStepOutcome = {
          index: step.index,
          kind: "qr_validation",
          decision: step.decision,
          amountMinor: step.amountMinor,
          ruleCode: step.ruleCode,
          score: null,
          defenseLayer: defenseLayers[0] ?? null,
          defenseLayers,
          defenseWarnings,
          defenseCodes,
        };
        steps.push(outcome);
        await input.recordStep({
          ...outcome,
          currency: LAB_CURRENCY,
          message: step.message,
          actorUserId: null,
        });
      }
      return { steps, verdict: computeLabVerdict(QR_ADVERSARIAL_LAB, steps) };
    },
  };
}

export type LabRunner = ReturnType<typeof createLabRunner>;
