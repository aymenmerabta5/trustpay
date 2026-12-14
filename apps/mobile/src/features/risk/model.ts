import { formatAmountMinor } from "@repo/kernel";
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
