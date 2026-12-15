// Pre-scoring bridge between QR payload validation and the fraud policy.
//
// The QR validator runs before the model: a hard reject (bad CRC, unknown or
// suspended merchant, amount mismatch, collect request disguised as a payment)
// becomes a block, while warnings stay advisory reasons. Everything here is
// pure so the mapping is testable without a database.

import type { FraudPreScoringContext } from "../fraud/policy";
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
