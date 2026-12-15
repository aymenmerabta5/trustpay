// Pure retention planning: decides keep/anonymise for one record from its
// category, age and legal-hold state. The DB sweep in `retention-service.ts`
// applies these decisions; the policy window itself lives in
// `risk/privacy/retention.ts` (`RETENTION_POLICY`).

import { RETENTION_POLICY, canRetain, type DataCategory } from "../risk/privacy/retention";

export type RetentionAction = "keep" | "anonymise";
export type RetentionReason = "within_retention" | "expired" | "legal_hold" | "invalid_age";

export interface RetentionCandidate {
  id: string;
  category: DataCategory;
  ageDays: number;
  /** True when an active legal hold covers the record's data subject. */
  legalHold?: boolean;
}

export interface RetentionDecision {
  id: string;
  category: DataCategory;
  action: RetentionAction;
  reason: RetentionReason;
  retentionDays: number;
}

/**
 * Plan one action per candidate. A legal hold always wins over an expired
 * window; the boundary follows `canRetain` (a record exactly at the limit is
 * kept). Negative or non-finite ages are never treated as fresh: they are kept
 * with `invalid_age` so a bad clock cannot silently delete data.
 */
export function planRetention(candidates: readonly RetentionCandidate[]): RetentionDecision[] {
  return candidates.map((candidate) => {
    const retentionDays = RETENTION_POLICY[candidate.category]?.retentionDays ?? 0;
    if (!Number.isFinite(candidate.ageDays) || candidate.ageDays < 0) {
      return {
        id: candidate.id,
        category: candidate.category,
        action: "keep",
        reason: "invalid_age",
        retentionDays,
      };
    }
    if (candidate.legalHold) {
      return {
        id: candidate.id,
        category: candidate.category,
        action: "keep",
        reason: "legal_hold",
        retentionDays,
      };
    }
    return canRetain(candidate.category, candidate.ageDays)
      ? {
          id: candidate.id,
          category: candidate.category,
          action: "keep",
          reason: "within_retention",
          retentionDays,
        }
      : {
          id: candidate.id,
          category: candidate.category,
          action: "anonymise",
          reason: "expired",
          retentionDays,
        };
  });
}

export interface LegalHold {
  id: string;
  subjectUserId: string;
  reason: string;
  reference: string | null;
  createdAt: Date;
  expiresAt: Date | null;
}

/** A hold without an end date lasts until it is explicitly released. */
export function isLegalHoldActive(hold: LegalHold, now: Date): boolean {
  return hold.expiresAt === null || hold.expiresAt.getTime() > now.getTime();
}

export function activeLegalHoldsFor(
  holds: readonly LegalHold[],
  subjectUserId: string | null | undefined,
  now: Date,
): LegalHold[] {
  if (!subjectUserId) return [];
  return holds.filter(
    (hold) => hold.subjectUserId === subjectUserId && isLegalHoldActive(hold, now),
  );
}

export function isSubjectHeld(
  holds: readonly LegalHold[],
  subjectUserId: string | null | undefined,
  now: Date,
): boolean {
  return activeLegalHoldsFor(holds, subjectUserId, now).length > 0;
}

/** Audit actions that make holds append-only: create and release events. */
export const LEGAL_HOLD_ACTIONS = {
  created: "privacy.legal_hold_created",
  released: "privacy.legal_hold_released",
} as const;

export function ageInDays(createdAt: Date, now: Date): number {
  return (now.getTime() - createdAt.getTime()) / 86_400_000;
}
