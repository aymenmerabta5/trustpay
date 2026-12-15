import { formatAmountMinor } from "@repo/kernel";
import { reasonCodeToSafetyMessage } from "@repo/services/risk-safety";
import type { RiskLocale, RiskMessageKey } from "./messages";
import type { ChallengeStatus, RiskChallenge } from "./types";

/**
 * Pure helpers for the step-up challenge screen: code shape, status copy,
 * and amount/expiry formatting. No React or network access here.
 */

export function isSixDigitCode(value: string): boolean {
  return /^\d{6}$/.test(value.trim());
}

export function challengeStatusMessageKey(
  status: ChallengeStatus,
  alreadyConsumed: boolean,
): RiskMessageKey | null {
  switch (status) {
    case "consumed":
      return alreadyConsumed ? "challenge.alreadyVerified" : "challenge.success";
    case "expired":
      return "challenge.expired";
    case "locked":
      return "challenge.locked";
    default:
      return null;
  }
}

export function challengeAmount(
  challenge: RiskChallenge | null,
  locale: RiskLocale,
): string | null {
  if (!challenge || challenge.amountMinor === null || !challenge.currency) return null;
  return formatAmountMinor(challenge.amountMinor, challenge.currency, locale);
}

export function challengeExpiryTime(
  challenge: RiskChallenge | null,
  locale: RiskLocale,
): string | null {
  if (!challenge?.expiresAt) return null;
  const date = new Date(challenge.expiresAt);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { timeStyle: "short" }).format(date);
}

const REASON_CODE_TOKEN = /RC_[A-Z0-9_]+/i;

/**
 * Customer-facing explanation for a raw server reason. The reason may carry a
 * detector code inside free text, so the first RC_* token is extracted
 * case-insensitively and resolved through the shared safety catalog. Raw text
 * without a code falls back to the catalog's cautious unknown-code message.
 * Pure and deterministic: no React, locale detection or network access.
 */
export function customerSafetyMessage(
  reason: string,
  locale: RiskLocale,
): { title: string; body: string } {
  const token = typeof reason === "string" ? REASON_CODE_TOKEN.exec(reason) : null;
  const message = reasonCodeToSafetyMessage(token ? token[0].toUpperCase() : "RC_UNKNOWN", locale);
  return { title: message.title, body: message.body };
}
