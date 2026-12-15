// Pure case grouping and prioritisation for C1 fraud alerts.
//
// No DB, network or ambient-clock imports: `now` is injected by the caller (it
// only defaults to the current time when omitted), so every function is
// deterministic for a given input. The matching Drizzle tables live in
// `packages/database/src/schema/risk-cases.ts`; this module only models data.
//
// Money is always expressed in minor units (integers, 1/100 DZD), matching the
// `*_minor` columns in the database. Never pass major-unit DZD amounts here.

import { parseInstant } from "../instant";

export type CaseEntityKind = "payer" | "device" | "merchant" | "beneficiary";

/** Default entity precedence when grouping alerts into cases. */
export const CASE_ENTITY_ORDER: readonly CaseEntityKind[] = [
  "payer",
  "device",
  "merchant",
  "beneficiary",
];

export const DEFAULT_SLA_HOURS = 24;
export const MIN_SLA_HOURS = 1;

export interface CaseCandidate {
  queueId: string;
  txnId: string;
  payerIdHash: string | null;
  deviceIdHash: string | null;
  merchantIdHash: string | null;
  beneficiaryIdHash: string | null;
  /** Transaction amount in minor units (integer, 1/100 DZD). */
  amountMinor: number;
  score: number;
  /** Expected loss in minor units (integer, 1/100 DZD); negatives are clamped to 0. */
  expectedLossMinor: number;
  flaggedAt: Date | string;
  status: string;
  reasonCodes: readonly string[];
}

export interface CaseGroup {
  caseId: string;
  items: CaseCandidate[];
  primaryEntityHash: string;
  entityKind: CaseEntityKind;
  /** Sum of the items' clamped expected losses, in minor units (1/100 DZD); never negative. */
  expectedLossMinor: number;
  maxScore: number;
  itemCount: number;
  oldestFlaggedAt: Date;
  slaDueAt: Date;
  priority: number;
}

export interface GroupAlertsOptions {
  /** Reference time for age and SLA. Defaults to the current time. */
  now?: Date | string;
  /** SLA base in hours (default 24, floored at 1). Negative or non-finite throws RangeError. */
  slaHours?: number;
  /** Entity precedence. Defaults to payer, device, merchant, beneficiary. */
  entityOrder?: readonly CaseEntityKind[];
}

export interface CasePriorityInput {
  /** Expected loss in minor units (integer, 1/100 DZD); negatives count as 0. */
  expectedLossMinor: number;
  oldestFlaggedAt: Date | string;
  now: Date | string;
  maxScore: number;
  itemCount: number;
  severity?: "low" | "normal" | "high";
}

const HOUR_MS = 3_600_000;

const CASE_ENTITY_KINDS: ReadonlySet<string> = new Set(CASE_ENTITY_ORDER);

const SEVERITY_BASE: Readonly<Record<"low" | "normal" | "high", number>> = {
  low: 0,
  normal: 10,
  high: 25,
};

/** Minor units (1/100) in one DZD. */
const MINOR_PER_DZD = 100;
/** Expected loss that counts as "one unit" of loss pressure, in DZD. */
const LOSS_REFERENCE_DZD = 1_000;
const LOSS_REFERENCE_MINOR = LOSS_REFERENCE_DZD * MINOR_PER_DZD;
const LOSS_WEIGHT = 12;
const AGE_WEIGHT = 1.5;
const AGE_CAP_HOURS = 48;
const SCORE_WEIGHT = 20;
const REPEAT_WEIGHT = 3;
const REPEAT_CAP = 20;
/** Priority points that remove one hour from the SLA. */
const PRIORITY_PER_SLA_HOUR = 10;

function toDate(value: Date | string, label: string): Date {
  try {
    return parseInstant(value);
  } catch {
    throw new RangeError(`${label} is not a valid date`);
  }
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Expected-loss inputs are minor units; negative or non-finite values count as 0. */
function nonNegativeLoss(value: number): number {
  return Math.max(0, finiteOrZero(value));
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function normalizeSlaHours(value: number | undefined): number {
  if (value === undefined) return DEFAULT_SLA_HOURS;
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`slaHours must be a finite non-negative number, received ${value}`);
  }
  return Math.max(MIN_SLA_HOURS, value);
}

function normalizeEntityOrder(
  order: readonly CaseEntityKind[] | undefined,
): readonly CaseEntityKind[] {
  if (!order) return CASE_ENTITY_ORDER;
  const seen = new Set<CaseEntityKind>();
  const normalized: CaseEntityKind[] = [];
  for (const kind of order) {
    if (!CASE_ENTITY_KINDS.has(kind) || seen.has(kind)) continue;
    seen.add(kind);
    normalized.push(kind);
  }
  return normalized.length > 0 ? normalized : CASE_ENTITY_ORDER;
}

function entityHashOf(item: CaseCandidate, kind: CaseEntityKind): string | null {
  let raw: string | null;
  switch (kind) {
    case "payer":
      raw = item.payerIdHash;
      break;
    case "device":
      raw = item.deviceIdHash;
      break;
    case "merchant":
      raw = item.merchantIdHash;
      break;
    case "beneficiary":
      raw = item.beneficiaryIdHash;
      break;
  }
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function firstEntity(
  item: CaseCandidate,
  order: readonly CaseEntityKind[],
): { kind: CaseEntityKind; hash: string } | null {
  for (const kind of order) {
    const hash = entityHashOf(item, kind);
    if (hash) return { kind, hash };
  }
  return null;
}

/** Stable case key: `<entityKind>:<entityHash>` (never a raw identifier). */
export function caseIdFor(entityKind: string, entityHash: string): string {
  return `${entityKind.trim()}:${entityHash.trim()}`;
}

/**
 * Priority score, higher = more urgent:
 *
 * ```
 * round(
 *   severityBase               // low 0, normal 10, high 25
 * + 12 * log1p(lossMinor / 100 / 1000) // expected loss in minor units, 1,000 DZD reference
 * + 1.5 * min(ageHours, 48)     // hours since the oldest alert was flagged
 * + 20 * clamp01(maxScore)      // strongest model score in the case
 * + min(20, 3 * (items - 1))    // repeat count
 * )
 * ```
 *
 * Future `oldestFlaggedAt` timestamps count as zero age, negative or
 * non-finite values are treated as zero, and the result is always an integer.
 */
export function casePriority(input: CasePriorityInput): number {
  const now = toDate(input.now, "now");
  const flaggedAt = toDate(input.oldestFlaggedAt, "oldestFlaggedAt");
  const severity = input.severity ?? "normal";
  const base = SEVERITY_BASE[severity] ?? SEVERITY_BASE.normal;

  const loss = nonNegativeLoss(input.expectedLossMinor);
  const ageHours = Math.max(0, (now.getTime() - flaggedAt.getTime()) / HOUR_MS);
  const cappedAge = Math.min(ageHours, AGE_CAP_HOURS);
  const score = clamp01(input.maxScore);
  const repeats = Math.max(0, Math.floor(finiteOrZero(input.itemCount)) - 1);
  const repeatPoints = Math.min(REPEAT_CAP, repeats * REPEAT_WEIGHT);

  return Math.round(
    base +
      LOSS_WEIGHT * Math.log1p(loss / LOSS_REFERENCE_MINOR) +
      AGE_WEIGHT * cappedAge +
      SCORE_WEIGHT * score +
      repeatPoints,
  );
}

/**
 * SLA deadline: `max(1, baseHours - priority / 10)` hours after `flaggedAt`.
 * `baseHours` defaults to 24 and finite values are floored at 1 (so `0` and
 * `0.5` both give the 1 hour floor); negative or non-finite values throw
 * `RangeError`. A priority of 0 or less keeps the full base, and higher
 * priority only ever shortens the deadline (down to the 1 hour floor).
 */
export function slaDueAt(
  flaggedAt: Date | string,
  priority: number,
  options?: { baseHours?: number },
): Date {
  const flagged = toDate(flaggedAt, "flaggedAt");
  const baseHours = normalizeSlaHours(options?.baseHours);
  const points = Math.max(0, finiteOrZero(priority));
  const hours = Math.max(MIN_SLA_HOURS, baseHours - points / PRIORITY_PER_SLA_HOUR);
  return new Date(flagged.getTime() + hours * HOUR_MS);
}

/**
 * Group alerts into cases by the first available entity hash in `entityOrder`
 * (default payer, device, merchant, beneficiary). An alert with no entity
 * hash is its own case keyed by its queue id under the first effective entity
 * kind. Aggregates are order independent: each item's expected loss is clamped
 * to >= 0 and summed (minor units, so a negative item can never reduce the case
 * total), the score is the maximum, and the oldest flag drives age and SLA.
 *
 * Output order is deterministic: priority (desc), expected loss (desc),
 * oldest flag (asc), then case id (asc).
 */
export function groupAlertsIntoCases(
  items: readonly CaseCandidate[],
  options?: GroupAlertsOptions,
): CaseGroup[] {
  const now = toDate(options?.now ?? new Date(), "now");
  const slaHours = normalizeSlaHours(options?.slaHours);
  const entityOrder = normalizeEntityOrder(options?.entityOrder);
  const fallbackKind = entityOrder[0] ?? "payer";

  const grouped = new Map<
    string,
    { entityKind: CaseEntityKind; entityHash: string; items: CaseCandidate[] }
  >();

  for (const item of items) {
    const entity = firstEntity(item, entityOrder);
    const entityKind = entity?.kind ?? fallbackKind;
    const entityHash = entity?.hash ?? item.queueId;
    const caseId = caseIdFor(entityKind, entityHash);
    const existing = grouped.get(caseId);
    if (existing) existing.items.push(item);
    else grouped.set(caseId, { entityKind, entityHash, items: [item] });
  }

  const cases: CaseGroup[] = [];
  for (const [caseId, group] of grouped) {
    let expectedLossMinor = 0;
    let maxScore = 0;
    let oldestTime = Number.POSITIVE_INFINITY;
    for (const item of group.items) {
      expectedLossMinor += nonNegativeLoss(item.expectedLossMinor);
      maxScore = Math.max(maxScore, finiteOrZero(item.score));
      oldestTime = Math.min(oldestTime, toDate(item.flaggedAt, "flaggedAt").getTime());
    }
    const oldestFlaggedAt = new Date(oldestTime);
    const itemCount = group.items.length;
    const priority = casePriority({
      expectedLossMinor,
      oldestFlaggedAt,
      now,
      maxScore,
      itemCount,
    });
    cases.push({
      caseId,
      items: group.items,
      primaryEntityHash: group.entityHash,
      entityKind: group.entityKind,
      expectedLossMinor,
      maxScore,
      itemCount,
      oldestFlaggedAt,
      slaDueAt: slaDueAt(oldestFlaggedAt, priority, { baseHours: slaHours }),
      priority,
    });
  }

  cases.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.expectedLossMinor !== a.expectedLossMinor)
      return b.expectedLossMinor - a.expectedLossMinor;
    const byOldest = a.oldestFlaggedAt.getTime() - b.oldestFlaggedAt.getTime();
    if (byOldest !== 0) return byOldest;
    return compareStrings(a.caseId, b.caseId);
  });
  return cases;
}

/**
 * Most frequent reason codes, deduplicated, ties broken by first occurrence
 * (then code), at most `limit` entries (default 3). Empty codes are ignored.
 */
export function topCaseDrivers(reasonCodes: readonly string[], limit = 3): string[] {
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 3;
  if (max === 0) return [];

  const counts = new Map<string, { count: number; firstIndex: number }>();
  for (const [index, raw] of reasonCodes.entries()) {
    const code = raw.trim();
    if (!code) continue;
    const entry = counts.get(code);
    if (entry) entry.count += 1;
    else counts.set(code, { count: 1, firstIndex: index });
  }

  return [...counts.entries()]
    .sort(
      (a, b) =>
        b[1].count - a[1].count || a[1].firstIndex - b[1].firstIndex || compareStrings(a[0], b[0]),
    )
    .slice(0, max)
    .map(([code]) => code);
}
