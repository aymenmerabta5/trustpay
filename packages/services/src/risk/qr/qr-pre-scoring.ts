// Pre-scoring bridge between QR payload validation and the fraud policy.
//
// The QR validator runs before the model: a hard reject (bad CRC, unknown or
// suspended merchant, amount mismatch, collect request disguised as a payment)
// becomes a block, while warnings stay advisory reasons. Everything here is
// pure so the mapping is testable without a database.

import type { FraudPreScoringContext } from "../fraud/policy";
import type { VelocitySnapshot } from "../fraud/velocity-windows";
import type { QrValidationResult } from "./qr-integrity";

/** Customer-safe summary of what the QR check saw (no raw identifiers). */
export interface QrVerificationSummary {
  merchantName: string | null;
  merchantTrusted: boolean;
  isDynamic: boolean;
  hardRejects: string[];
  warnings: string[];
  boundAmountDzd: number | null;
}

/**
 * Hard rejects force a block; warnings only add explaining reasons and never
 * raise the decision on their own.
 */
export function qrPreScoringContext(result: QrValidationResult): FraudPreScoringContext {
  return {
    decision: result.hardRejects.length > 0 ? "block" : "approve",
    reasonCodes: result.reasonCodes,
  };
}

export function qrVerificationSummary(
  result: QrValidationResult,
  merchantTrusted: boolean,
): QrVerificationSummary {
  return {
    merchantName: result.displayMerchantName,
    merchantTrusted,
    isDynamic: result.isDynamic,
    hardRejects: [...result.hardRejects],
    warnings: [...result.warnings],
    boundAmountDzd: result.boundAmountDzd,
  };
}

export const MULE_CASH_IN_REASON = "RC_MULE_CASH_IN";

/**
 * Turns point-in-time cross-entity links into an advisory pre-scoring context:
 * one device/beneficiary/IP shared by several payers is the cash-in shape of a
 * mule account. It can only raise severity to review, never block.
 */
export function velocityLinkPreScoring(snapshot: VelocitySnapshot): FraudPreScoringContext {
  if (snapshot.crossEntityLinks.length === 0) return { reasonCodes: [] };
  const kinds = [...new Set(snapshot.crossEntityLinks.map((link) => link.kind))].sort();
  const distinctPayers = Math.max(...snapshot.crossEntityLinks.map((link) => link.distinctPayers));
  return {
    decision: "review",
    reasonCodes: [
      {
        code: MULE_CASH_IN_REASON,
        label: "Shared device across payers",
        detail: `Cash-in identity is shared by ${distinctPayers} payers (${kinds.join(", ")}); possible mule account.`,
        source: "rule",
      },
    ],
  };
}
