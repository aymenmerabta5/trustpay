// Point-in-time, multi-window velocity and burst-shape features for QR
// payment fraud detection.
//
// Pure module: no `server-only`, DB or network imports. Identifiers never
// leave this module in the clear; every entity or shared id is returned as a
// SHA-256 hex digest.
//
// Window semantics: a window of `ms` milliseconds is the half-open interval
// `(asOf - ms, asOf)`. An event exactly on either edge is excluded and only
// events strictly before `asOf` are ever considered.
//
// Determinism: events are ordered by (timestamp, eventId, amount) before any
// sum, gap or median is computed, and links are sorted by kind then id hash,
// so the snapshot does not depend on the input array order.
//
// Burst shape: measured over the subject payer's events in the effective 1h
// window. `spanMs` is newest minus oldest, `medianInterArrivalMs` is the
// median gap between consecutive events, and `amountPerMinute` is
// `amountDzd / max(spanMinutes, 1)` -- the one-minute floor keeps an instant
// burst from dividing by ~0.
//
// Cross-entity links: inside the link window, events are grouped by shared
// device / beneficiary / IP; a link is emitted only when at least two
// distinct payers share the id, one entry per kind and shared id.
//
// Timestamps: `Date` objects and zone-qualified strings are absolute; a naive
// ISO string without a zone is read as UTC so the result is independent of
// the host timezone. Invalid timestamps and negative or non-finite amounts
// throw. Zero amounts are allowed (a zero-value event still counts).

import { createHash } from "node:crypto";

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export interface PaymentEvent {
  eventId: string;
  occurredAt: Date | string;
  amountDzd: number;
  payerId: string;
  deviceId?: string | null;
  merchantId?: string | null;
  beneficiaryId?: string | null;
  ip?: string | null;
  qrId?: string | null;
}

export type VelocityEntity = "payer" | "device" | "merchant" | "beneficiary" | "ip" | "qr";

export interface WindowSpec {
  label: "1m" | "1h" | "24h" | "7d";
  ms: number;
}

export const DEFAULT_VELOCITY_WINDOWS: readonly WindowSpec[] = Object.freeze([
  Object.freeze({ label: "1m", ms: MINUTE_MS }),
  Object.freeze({ label: "1h", ms: HOUR_MS }),
  Object.freeze({ label: "24h", ms: DAY_MS }),
  Object.freeze({ label: "7d", ms: 7 * DAY_MS }),
]);

export interface EntityWindowAggregate {
  window: string;
  count: number;
  amountDzd: number;
  /** Largest single amount in the window; 0 when the window is empty. */
  maxAmountDzd: number;
  /** Mean gap between consecutive events, or null when count < 2. */
  meanInterArrivalMs: number | null;
}

export interface EntityVelocity {
  entity: VelocityEntity;
  entityIdHash: string;
  windows: Record<string, EntityWindowAggregate>;
}

export interface BurstShape {
  count: number;
  amountDzd: number;
  /** Newest minus oldest event time; 0 for fewer than 2 events. */
  spanMs: number;
  medianInterArrivalMs: number | null;
  /** amountDzd divided by at least one minute. */
  amountPerMinute: number;
}

export interface CrossEntityLink {
  kind: "device_across_payers" | "beneficiary_across_payers" | "ip_across_payers";
  sharedIdHash: string;
  distinctPayers: number;
  window: string;
}

export interface VelocitySnapshot {
  /** ISO-8601 UTC instant the snapshot was computed at. */
  asOf: string;
  entities: EntityVelocity[];
  burst: BurstShape;
  crossEntityLinks: CrossEntityLink[];
}

/** Subject identifiers under evaluation; absent/null ids are omitted. */
export interface VelocitySubject {
  payerId: string;
  deviceId?: string | null;
  merchantId?: string | null;
  beneficiaryId?: string | null;
  ip?: string | null;
  qrId?: string | null;
}

export interface VelocityOptions {
  windows?: readonly WindowSpec[];
  linkWindow?: "1h" | "24h" | "7d";
}

/** Stable SHA-256 hex digest for an entity or shared identifier. */
export function hashEntityId(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

const ENTITY_KINDS: readonly VelocityEntity[] = [
  "payer",
  "device",
  "merchant",
  "beneficiary",
  "ip",
  "qr",
];

const EVENT_ENTITY_FIELD: Record<
  VelocityEntity,
  (event: PaymentEvent) => string | null | undefined
> = {
  payer: (event) => event.payerId,
  device: (event) => event.deviceId,
  merchant: (event) => event.merchantId,
  beneficiary: (event) => event.beneficiaryId,
  ip: (event) => event.ip,
  qr: (event) => event.qrId,
};

const SUBJECT_ENTITY_FIELD: Record<
  VelocityEntity,
  (subject: VelocitySubject) => string | null | undefined
> = {
  payer: (subject) => subject.payerId,
  device: (subject) => subject.deviceId,
  merchant: (subject) => subject.merchantId,
  beneficiary: (subject) => subject.beneficiaryId,
  ip: (subject) => subject.ip,
  qr: (subject) => subject.qrId,
};

interface TimedEvent {
  event: PaymentEvent;
  at: number;
}

function isPresentId(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

const ISO_WITHOUT_OFFSET = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?)?$/;
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;

function toEpochMs(value: Date | string, label: string): number {
  if (value instanceof Date) {
    const ms = value.getTime();
    if (!Number.isFinite(ms)) throw new Error(`${label} is not a valid timestamp`);
    return ms;
  }
  if (typeof value !== "string") throw new Error(`${label} is not a valid timestamp`);
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error(`${label} is not a valid timestamp`);
  let candidate = trimmed;
  if (ISO_WITHOUT_OFFSET.test(trimmed) && !HAS_OFFSET.test(trimmed)) {
    // Naive ISO timestamp: read it as UTC instead of the host timezone.
    const iso = trimmed.replace(" ", "T");
    candidate = /^\d{4}-\d{2}-\d{2}$/.test(iso)
      ? `${iso}T00:00:00Z`
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(iso)
        ? `${iso}:00Z`
        : `${iso}Z`;
  }
  const ms = Date.parse(candidate);
  if (!Number.isFinite(ms)) throw new Error(`${label} is not a valid timestamp`);
  return ms;
}

function compareTimedEvents(a: TimedEvent, b: TimedEvent): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1;
  if (a.event.eventId !== b.event.eventId) return a.event.eventId < b.event.eventId ? -1 : 1;
  if (a.event.amountDzd !== b.event.amountDzd) {
    return a.event.amountDzd < b.event.amountDzd ? -1 : 1;
  }
  return 0;
}

function resolveWindows(windows: readonly WindowSpec[] | undefined): WindowSpec[] {
  const source = windows ?? DEFAULT_VELOCITY_WINDOWS;
  if (source.length === 0) throw new Error("windows must contain at least one window");
  const seen = new Set<string>();
  return source.map((spec) => {
    if (!Number.isFinite(spec.ms) || spec.ms <= 0) {
      throw new Error(`window ${spec.label} has an invalid duration`);
    }
    if (seen.has(spec.label)) throw new Error(`duplicate window label ${spec.label}`);
    seen.add(spec.label);
    return { label: spec.label, ms: spec.ms };
  });
}

function effectiveWindowMs(windows: readonly WindowSpec[], label: WindowSpec["label"]): number {
  const spec = windows.find((window) => window.label === label);
  if (spec) return spec.ms;
  const fallback = DEFAULT_VELOCITY_WINDOWS.find((window) => window.label === label);
  if (!fallback) throw new Error(`window ${label} is not defined`);
  return fallback.ms;
}

function consecutiveGaps(entries: readonly TimedEvent[]): number[] {
  const gaps: number[] = [];
  for (let index = 1; index < entries.length; index += 1) {
    gaps.push(entries[index]!.at - entries[index - 1]!.at);
  }
  return gaps;
}

function meanInterArrivalMs(entries: readonly TimedEvent[]): number | null {
  if (entries.length < 2) return null;
  const gaps = consecutiveGaps(entries);
  let sum = 0;
  for (const gap of gaps) sum += gap;
  return sum / gaps.length;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle]!;
  return (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function aggregateWindow(window: string, entries: readonly TimedEvent[]): EntityWindowAggregate {
  let amountDzd = 0;
  let maxAmountDzd = 0;
  for (const entry of entries) {
    amountDzd += entry.event.amountDzd;
    if (entry.event.amountDzd > maxAmountDzd) maxAmountDzd = entry.event.amountDzd;
  }
  return {
    window,
    count: entries.length,
    amountDzd,
    maxAmountDzd,
    meanInterArrivalMs: meanInterArrivalMs(entries),
  };
}

function computeBurstShape(entries: readonly TimedEvent[]): BurstShape {
  const count = entries.length;
  let amountDzd = 0;
  for (const entry of entries) amountDzd += entry.event.amountDzd;
  const spanMs = count > 1 ? entries[count - 1]!.at - entries[0]!.at : 0;
  const spanMinutes = spanMs / MINUTE_MS;
  return {
    count,
    amountDzd,
    spanMs,
    medianInterArrivalMs: median(consecutiveGaps(entries)),
    amountPerMinute: amountDzd / Math.max(spanMinutes, 1),
  };
}

const LINK_KINDS: readonly {
  kind: CrossEntityLink["kind"];
  entity: VelocityEntity;
}[] = [
  { kind: "device_across_payers", entity: "device" },
  { kind: "beneficiary_across_payers", entity: "beneficiary" },
  { kind: "ip_across_payers", entity: "ip" },
];

function computeCrossEntityLinks(
  events: readonly TimedEvent[],
  asOfMs: number,
  linkWindowMs: number,
  windowLabel: string,
): CrossEntityLink[] {
  const links: CrossEntityLink[] = [];
  const windowStart = asOfMs - linkWindowMs;
  for (const { kind, entity } of LINK_KINDS) {
    const payersBySharedId = new Map<string, Set<string>>();
    for (const entry of events) {
      if (entry.at <= windowStart) continue;
      if (!isPresentId(entry.event.payerId)) continue;
      const sharedId = EVENT_ENTITY_FIELD[entity](entry.event);
      if (!isPresentId(sharedId)) continue;
      let payers = payersBySharedId.get(sharedId);
      if (!payers) {
        payers = new Set<string>();
        payersBySharedId.set(sharedId, payers);
      }
      payers.add(entry.event.payerId);
    }
    const found = [...payersBySharedId.entries()]
      .filter(([, payers]) => payers.size >= 2)
      .map(([sharedId, payers]) => ({
        kind,
        sharedIdHash: hashEntityId(sharedId),
        distinctPayers: payers.size,
        window: windowLabel,
      }))
      .sort((a, b) => (a.sharedIdHash < b.sharedIdHash ? -1 : 1));
    links.push(...found);
  }
  return links;
}

/**
 * Point-in-time velocity snapshot for one payment subject.
 *
 * Only events strictly before `asOf` count. Entities whose subject id is
 * missing (undefined, null or blank) are omitted; the payer burst and the
 * cross-entity links still use every supplied event.
 */
export function computePointInTimeVelocity(
  events: readonly PaymentEvent[],
  asOf: Date | string,
  subject: VelocitySubject,
  options: VelocityOptions = {},
): VelocitySnapshot {
  const asOfMs = toEpochMs(asOf, "asOf");
  const windows = resolveWindows(options.windows);
  const linkWindow = options.linkWindow ?? "1h";
  if (linkWindow !== "1h" && linkWindow !== "24h" && linkWindow !== "7d") {
    throw new Error("linkWindow must be one of 1h, 24h, 7d");
  }
  const linkWindowMs = effectiveWindowMs(windows, linkWindow);
  const burstWindowMs = effectiveWindowMs(windows, "1h");

  const ordered: TimedEvent[] = events
    .map((event, index) => {
      const at = toEpochMs(event.occurredAt, `events[${index}].occurredAt`);
      if (!Number.isFinite(event.amountDzd) || event.amountDzd < 0) {
        throw new Error(`events[${index}].amountDzd must be a finite non-negative number`);
      }
      return { event, at };
    })
    .sort(compareTimedEvents);

  const before = ordered.filter((entry) => entry.at < asOfMs);

  const entities: EntityVelocity[] = [];
  for (const entity of ENTITY_KINDS) {
    const rawId = SUBJECT_ENTITY_FIELD[entity](subject);
    if (!isPresentId(rawId)) continue;
    const entityEvents = before.filter(
      (entry) => EVENT_ENTITY_FIELD[entity](entry.event) === rawId,
    );
    const aggregates: Record<string, EntityWindowAggregate> = {};
    for (const spec of windows) {
      const inWindow = entityEvents.filter((entry) => entry.at > asOfMs - spec.ms);
      aggregates[spec.label] = aggregateWindow(spec.label, inWindow);
    }
    entities.push({ entity, entityIdHash: hashEntityId(rawId), windows: aggregates });
  }

  const payerId = isPresentId(subject.payerId) ? subject.payerId : null;
  const burstEvents = payerId
    ? before.filter(
        (entry) =>
          entry.at > asOfMs - burstWindowMs && EVENT_ENTITY_FIELD.payer(entry.event) === payerId,
      )
    : [];

  return {
    asOf: new Date(asOfMs).toISOString(),
    entities,
    burst: computeBurstShape(burstEvents),
    crossEntityLinks: computeCrossEntityLinks(before, asOfMs, linkWindowMs, linkWindow),
  };
}
