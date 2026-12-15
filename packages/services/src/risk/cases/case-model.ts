// Pure case grouping and prioritisation for C1 fraud alerts.
//
// No DB, network or ambient-clock imports: `now` is injected by the caller (it
// only defaults to the current time when omitted), so every function is
// deterministic for a given input. The matching Drizzle tables live in
// `packages/database/src/schema/risk-cases.ts`; this module only models data.
//
// Money is always expressed in minor units (integers, 1/100 DZD), matching the
// `*_minor` columns in the database. Never pass major-unit DZD amounts here.
//
// Grouping is entity correlation, not first-entity precedence: every alert
// links *all* of its entities (payer, device, merchant, beneficiary) and the
// connected components are the cases. A hundred alerts from one stolen device
// therefore become one case even when each alert has a different payer, which
// is exactly what a first-match rule gets wrong. The algorithm is the classic
// union-find (disjoint set) correlation used by SIEM/AML case managers, with a
// canonical representative so the result is order independent: the primary
// entity of a component is the entity shared by the most alerts, ties broken
// by the configured entity order and then by hash.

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

/** Investigation state of a grouped case, derived from its alerts. */
export type CaseInvestigationStatus = "open" | "in_review" | "escalated" | "closed";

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
  /** Analyst who currently owns the alert, when it was claimed. */
  assignedAnalystId?: string | null;
  /** When the alert was claimed (drives the case `claimedAt`). */
  claimedAt?: Date | string | null;
}

/** One entity that ties a case together, with how many alerts it appears on. */
export interface CaseLinkedEntity {
  kind: CaseEntityKind;
  hash: string;
  itemCount: number;
}

export interface CaseGroup {
  caseId: string;
  items: CaseCandidate[];
  primaryEntityHash: string;
  entityKind: CaseEntityKind;
  /** Every entity in the connected component, canonical order. */
  linkedEntities: CaseLinkedEntity[];
  /** Sum of the items' clamped expected losses, in minor units (1/100 DZD); never negative. */
  expectedLossMinor: number;
  maxScore: number;
  itemCount: number;
  oldestFlaggedAt: Date;
  /** Hours since the oldest alert was flagged (never negative). */
  alertAgeHours: number;
  slaDueAt: Date;
  priority: number;
  /** Aggregated investigation state: escalated > in_review > open/closed. */
  status: CaseInvestigationStatus;
  /** Distinct analysts assigned to any alert in the case, sorted. */
  assignedAnalystIds: string[];
  /** Earliest claim time in the case, or null when nobody claimed an alert. */
  claimedAt: Date | null;
  /** Most frequent reason codes across the case, deterministic order. */
  topReasonCodes: string[];
}

export interface GroupAlertsOptions {
  /** Reference time for age and SLA. Defaults to the current time. */
  now?: Date | string;
  /** SLA base in hours (default 24, floored at 1). Negative or non-finite throws RangeError. */
  slaHours?: number;
  /** Entity precedence used to name a case when entities tie. Defaults to payer, device, merchant, beneficiary. */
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

interface EntityRef {
  kind: CaseEntityKind;
  hash: string;
  key: string;
}

function entityKey(kind: CaseEntityKind, hash: string): string {
  return `${kind}:${hash}`;
}

function entitiesOf(item: CaseCandidate, order: readonly CaseEntityKind[]): EntityRef[] {
  const entities: EntityRef[] = [];
  const seen = new Set<string>();
  // Walk every declared kind, including ones omitted from a custom order: a
  // device link must count even when the caller only ordered merchant first.
  const kinds: CaseEntityKind[] = [...order];
  for (const kind of CASE_ENTITY_ORDER) {
    if (!kinds.includes(kind)) kinds.push(kind);
  }
  for (const kind of kinds) {
    const hash = entityHashOf(item, kind);
    if (!hash) continue;
    const key = entityKey(kind, hash);
    if (seen.has(key)) continue;
    seen.add(key);
    entities.push({ kind, hash, key });
  }
  return entities;
}

/** Disjoint-set forest with path compression and union by rank. */
class UnionFind {
  private readonly parent = new Map<string, string>();
  private readonly rank = new Map<string, number>();

  add(key: string): void {
    if (!this.parent.has(key)) {
      this.parent.set(key, key);
      this.rank.set(key, 0);
    }
  }

  find(key: string): string {
    this.add(key);
    let root = key;
    while (this.parent.get(root) !== root) root = this.parent.get(root) as string;
    let current = key;
    while (current !== root) {
      const next = this.parent.get(current) as string;
      this.parent.set(current, root);
      current = next;
    }
    return root;
  }

  union(a: string, b: string): string {
    let rootA = this.find(a);
    let rootB = this.find(b);
    if (rootA === rootB) return rootA;
    const rankA = this.rank.get(rootA) ?? 0;
    const rankB = this.rank.get(rootB) ?? 0;
    if (rankA < rankB) [rootA, rootB] = [rootB, rootA];
    this.parent.set(rootB, rootA);
    if (rankA === rankB) this.rank.set(rootA, rankA + 1);
    return rootA;
  }
}

/** Status of one alert, normalised to the case investigation vocabulary. */
function investigationStatusOf(items: readonly CaseCandidate[]): CaseInvestigationStatus {
  let hasEscalated = false;
  let hasInReview = false;
  let allClosed = true;
  for (const item of items) {
    if (item.status === "escalated") hasEscalated = true;
    if (item.status === "in_review") hasInReview = true;
    if (item.status !== "decided" && item.status !== "expired") allClosed = false;
  }
  if (hasEscalated) return "escalated";
  if (hasInReview) return "in_review";
  return allClosed ? "closed" : "open";
}

/**
 * Incrementally maintained entity-correlation graph. `add` only unions the
 * new alert's entities into the existing forest (no past alert is revisited),
 * and `groups` renders the connected components. Batch grouping is the same
 * class fed all alerts at once, so incremental and batch results agree by
 * construction for any insertion order.
 */
class CaseGraph {
  private readonly unionFind = new UnionFind();
  private readonly items: CaseCandidate[] = [];
  private readonly itemEntityKeys: string[][] = [];
  private readonly entityOrder: readonly CaseEntityKind[];

  constructor(entityOrder: readonly CaseEntityKind[]) {
    this.entityOrder = entityOrder;
  }

  add(item: CaseCandidate): void {
    const entities = entitiesOf(item, this.entityOrder);
    const keys = entities.map((entity) => entity.key);
    for (const key of keys) this.unionFind.add(key);
    for (let index = 1; index < keys.length; index += 1) {
      this.unionFind.union(keys[0] as string, keys[index] as string);
    }
    this.items.push(item);
    this.itemEntityKeys.push(keys);
  }

  get size(): number {
    return this.items.length;
  }

  groups(options: { now: Date; slaHours: number }): CaseGroup[] {
    const { now, slaHours } = options;
    interface Cluster {
      items: CaseCandidate[];
      entityCounts: Map<string, number>;
    }
    const clusters = new Map<string, Cluster>();

    for (const [index, item] of this.items.entries()) {
      const keys = this.itemEntityKeys[index] ?? [];
      // An alert without any usable entity is its own case, keyed by queue id
      // so a missing identifier can never silently merge unrelated alerts.
      const root =
        keys.length > 0 ? this.unionFind.find(keys[0] as string) : `\u0000${item.queueId}`;
      let cluster = clusters.get(root);
      if (!cluster) {
        cluster = { items: [], entityCounts: new Map<string, number>() };
        clusters.set(root, cluster);
      }
      cluster.items.push(item);
      for (const key of keys) {
        cluster.entityCounts.set(key, (cluster.entityCounts.get(key) ?? 0) + 1);
      }
    }

    const orderIndex = (kind: CaseEntityKind): number => {
      const index = this.entityOrder.indexOf(kind);
      return index >= 0 ? index : this.entityOrder.length + CASE_ENTITY_ORDER.indexOf(kind);
    };

    const cases: CaseGroup[] = [];
    for (const cluster of clusters.values()) {
      const linkedEntities: CaseLinkedEntity[] = [...cluster.entityCounts.entries()]
        .map(([key, itemCount]) => {
          const separator = key.indexOf(":");
          return {
            kind: key.slice(0, separator) as CaseEntityKind,
            hash: key.slice(separator + 1),
            itemCount,
          };
        })
        .sort(
          (a, b) =>
            orderIndex(a.kind) - orderIndex(b.kind) ||
            compareStrings(a.hash, b.hash) ||
            b.itemCount - a.itemCount,
        );

      // Canonical representative: most-shared entity first, then the declared
      // entity order, then the hash. Independent of insertion order.
      const primary = [...linkedEntities].sort(
        (a, b) =>
          b.itemCount - a.itemCount ||
          orderIndex(a.kind) - orderIndex(b.kind) ||
          compareStrings(a.hash, b.hash),
      )[0];

      const entityKind = primary?.kind ?? this.entityOrder[0] ?? "payer";
      const primaryEntityHash = primary?.hash ?? cluster.items[0]?.queueId ?? "";
      const caseId = caseIdFor(entityKind, primaryEntityHash);

      let expectedLossMinor = 0;
      let maxScore = 0;
      let oldestTime = Number.POSITIVE_INFINITY;
      const analystIds = new Set<string>();
      let claimedAt: Date | null = null;
      for (const item of cluster.items) {
        expectedLossMinor += nonNegativeLoss(item.expectedLossMinor);
        maxScore = Math.max(maxScore, finiteOrZero(item.score));
        oldestTime = Math.min(oldestTime, toDate(item.flaggedAt, "flaggedAt").getTime());
        if (item.assignedAnalystId) analystIds.add(item.assignedAnalystId);
        if (item.claimedAt !== null && item.claimedAt !== undefined) {
          const claimed = toDate(item.claimedAt, "claimedAt");
          if (claimedAt === null || claimed.getTime() < claimedAt.getTime()) claimedAt = claimed;
        }
      }
      const oldestFlaggedAt = new Date(oldestTime);
      const itemCount = cluster.items.length;
      const priority = casePriority({
        expectedLossMinor,
        oldestFlaggedAt,
        now,
        maxScore,
        itemCount,
      });
      const alertAgeHours = Math.max(0, (now.getTime() - oldestTime) / HOUR_MS);
      // Sort codes before tallying so ties break on the code, not input order.
      const reasonCodes = cluster.items
        .flatMap((item) => item.reasonCodes.map((code) => code.trim()))
        .filter(Boolean)
        .sort();

      cases.push({
        caseId,
        items: cluster.items,
        primaryEntityHash,
        entityKind,
        linkedEntities,
        expectedLossMinor,
        maxScore,
        itemCount,
        oldestFlaggedAt,
        alertAgeHours,
        slaDueAt: slaDueAt(oldestFlaggedAt, priority, { baseHours: slaHours }),
        priority,
        status: investigationStatusOf(cluster.items),
        assignedAnalystIds: [...analystIds].sort(),
        claimedAt,
        topReasonCodes: topCaseDrivers(reasonCodes),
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
 * Group alerts into cases by entity correlation: two alerts belong to the same
 * case when they share *any* of their payer, device, merchant or beneficiary
 * hashes, and membership is transitive (union-find). The case is named after
 * its most-shared entity, so 50 alerts on one stolen device form one
 * `device:<hash>` case even when every alert has a different payer.
 *
 * An alert with no entity hash is its own case keyed by its queue id under the
 * first effective entity kind. Aggregates are order independent: each item's
 * expected loss is clamped to >= 0 and summed (minor units, so a negative item
 * can never reduce the case total), the score is the maximum, and the oldest
 * flag drives age and SLA.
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
  const graph = new CaseGraph(entityOrder);
  for (const item of items) graph.add(item);
  return graph.groups({ now, slaHours });
}

/**
 * Incremental case grouper: `add` only unions the new alert into the forest,
 * so a stream of alerts costs one union per shared entity instead of
 * re-grouping history. `snapshot` renders the same groups as
 * `groupAlertsIntoCases` for the same alert set (tested for shuffled streams).
 */
export class IncrementalCaseGrouper {
  private readonly graph: CaseGraph;
  private readonly options: GroupAlertsOptions;

  constructor(options?: GroupAlertsOptions) {
    this.options = { ...options };
    this.graph = new CaseGraph(normalizeEntityOrder(options?.entityOrder));
  }

  add(item: CaseCandidate): void {
    this.graph.add(item);
  }

  addAll(items: readonly CaseCandidate[]): void {
    for (const item of items) this.add(item);
  }

  get size(): number {
    return this.graph.size;
  }

  snapshot(now?: Date | string): CaseGroup[] {
    const reference = toDate(now ?? this.options.now ?? new Date(), "now");
    return this.graph.groups({
      now: reference,
      slaHours: normalizeSlaHours(this.options.slaHours),
    });
  }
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
