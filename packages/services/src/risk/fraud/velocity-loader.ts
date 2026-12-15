// Database loader for the point-in-time velocity snapshot.
//
// The pure window math lives in `velocity-windows.ts`; this module only reads
// aggregates from Postgres and fills the same snapshot shape. Every query is
// point-in-time correct:
//
//   * the upper bound is STRICT (`< asOf`): an assessment created after a
//     backdated event time can never leak into that event's windows;
//   * the lower bound is OPEN (`> asOf - span`): a window is half-open,
//     `(asOf - span, asOf)`, matching `computePointInTimeVelocity`;
//   * aggregation happens in SQL (`count/sum/max/min ... filter`), so a busy
//     payer is never silently truncated at a row cap;
//   * the payment/assessment time is `coalesce(event_time, created_at)` so old
//     rows stay readable while new rows are judged on their event time.
//
// Identifiers never leave the snapshot in the clear: entity ids are SHA-256
// hashed exactly like the pure module (`hashEntityId`).

import { sql, type SQL } from "drizzle-orm";

import {
  DEFAULT_VELOCITY_WINDOWS,
  hashEntityId,
  type BurstShape,
  type CrossEntityLink,
  type EntityVelocity,
  type EntityWindowAggregate,
  type VelocityEntity,
  type VelocitySnapshot,
  type VelocitySubject,
  type WindowSpec,
} from "./velocity-windows";
import { parseInstant } from "../instant";

/** Minimal SQL executor: a Drizzle database or transaction handle. */
export interface VelocityRowExecutor {
  execute(query: SQL): Promise<unknown>;
}

export interface VelocityLoadInput {
  asOf: Date | string;
  subject: VelocitySubject;
  windows?: readonly WindowSpec[];
  /** Link window for shared-device/IP/beneficiary detection; defaults to 1h. */
  linkWindow?: "1h" | "24h" | "7d";
}

export interface LoadedVelocity {
  snapshot: VelocitySnapshot;
  /** Extra policy-only values derived from the snapshot (never model features). */
  policyValues: Record<string, number>;
  /** Exactly what the aggregates mean, persisted with the assessment. */
  windowDefinition: {
    asOf: string;
    bounds: "(asOf - span, asOf)";
    windows: { label: string; ms: number }[];
    linkWindow: string;
    sources: string[];
  };
}

interface WindowRow {
  label: string;
  payerCount: number;
  payerAmountMinor: number;
  payerMaxMinor: number;
  payerFirstAt: Date | null;
  payerLastAt: Date | null;
  beneficiaryCount: number;
  beneficiaryAmountMinor: number;
  beneficiaryMaxMinor: number;
  beneficiaryFirstAt: Date | null;
  beneficiaryLastAt: Date | null;
  deviceCount: number;
  deviceAmountMinor: number;
  deviceMaxMinor: number;
  deviceFirstAt: Date | null;
  deviceLastAt: Date | null;
  merchantCount: number;
  merchantAmountMinor: number;
  merchantMaxMinor: number;
  merchantFirstAt: Date | null;
  merchantLastAt: Date | null;
  ipCount: number;
  ipAmountMinor: number;
  ipMaxMinor: number;
  ipFirstAt: Date | null;
  ipLastAt: Date | null;
  qrCount: number;
  qrAmountMinor: number;
  qrMaxMinor: number;
  qrFirstAt: Date | null;
  qrLastAt: Date | null;
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: Record<string, unknown>[] }).rows;
  }
  throw new Error("Unexpected SQL result shape for velocity aggregates");
}

function num(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function dateOrNull(value: unknown): Date | null {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function toMinorDzd(value: unknown): number {
  return num(value) / 100;
}

function aggregate(
  window: string,
  count: number,
  amountDzd: number,
  maxAmountDzd: number,
  first: Date | null,
  last: Date | null,
): EntityWindowAggregate {
  return {
    window,
    count,
    amountDzd,
    maxAmountDzd,
    // Telescoping mean gap: (last - first) / (count - 1) is exactly the mean
    // of consecutive gaps for sorted events, so no row scan is needed.
    meanInterArrivalMs:
      count > 1 && first && last ? (last.getTime() - first.getTime()) / (count - 1) : null,
  };
}

const WINDOW_VALUES = sql`(values ('1m'::text, interval '1 minute'), ('1h'::text, interval '1 hour'), ('24h'::text, interval '24 hours'), ('7d'::text, interval '7 days'))`;

/** The SQL aggregate uses these exact spans; a custom spec would be a lie. */
function assertSupportedWindows(windows: readonly WindowSpec[]): void {
  const defaults = new Map(DEFAULT_VELOCITY_WINDOWS.map((spec) => [spec.label, spec.ms]));
  if (windows.length !== defaults.size) {
    throw new Error("loadVelocitySnapshot supports the default 1m/1h/24h/7d windows");
  }
  for (const spec of windows) {
    if (defaults.get(spec.label) !== spec.ms) {
      throw new Error(
        `Unsupported velocity window ${spec.label}=${spec.ms}ms in the database loader`,
      );
    }
  }
}

async function loadWindowRows(
  executor: VelocityRowExecutor,
  asOf: Date,
  subject: VelocitySubject,
): Promise<WindowRow[]> {
  const payer = subject.payerId;
  const beneficiary = subject.beneficiaryId ?? null;
  const device = subject.deviceId ?? null;
  const merchant = subject.merchantId ?? null;
  const ip = subject.ip ?? null;
  const qr = subject.qrId ?? null;

  // One statement = one MVCC snapshot for every entity/window aggregate, so
  // the windows cannot straddle a concurrent commit. Every join bound is
  // strictly point-in-time: `(asOf - span, asOf)`.
  const aggregateResult = await executor.execute(sql`
    with windows(label, span) as ${WINDOW_VALUES},
    assessment_events as (
      -- One row per payment: a re-assessment of the same subject must not
      -- inflate device/merchant/IP/QR velocity. The earliest assessment wins,
      -- so later re-scores never rewrite history.
      select distinct on (coalesce(a.subject_id, a.id::text))
        a.id,
        a.device_id,
        a.merchant_id,
        a.ip_address,
        a.qr_id,
        a.amount_minor,
        coalesce(a.event_time, a.created_at) as occurred_at
      from fraud_assessments a
      where coalesce(a.event_time, a.created_at) < ${asOf}
      order by coalesce(a.subject_id, a.id::text), coalesce(a.event_time, a.created_at), a.id
    ),
    transfer_aggregates as (
      select w.label,
        count(t.id) filter (where t.sender_user_id = ${payer})::int as payer_count,
        coalesce(sum(t.amount_minor) filter (where t.sender_user_id = ${payer}), 0)::bigint as payer_amount_minor,
        coalesce(max(t.amount_minor) filter (where t.sender_user_id = ${payer}), 0)::bigint as payer_max_minor,
        min(t.created_at) filter (where t.sender_user_id = ${payer}) as payer_first_at,
        max(t.created_at) filter (where t.sender_user_id = ${payer}) as payer_last_at,
        count(t.id) filter (where t.recipient_user_id = ${beneficiary}::text)::int as beneficiary_count,
        coalesce(sum(t.amount_minor) filter (where t.recipient_user_id = ${beneficiary}::text), 0)::bigint as beneficiary_amount_minor,
        coalesce(max(t.amount_minor) filter (where t.recipient_user_id = ${beneficiary}::text), 0)::bigint as beneficiary_max_minor,
        min(t.created_at) filter (where t.recipient_user_id = ${beneficiary}::text) as beneficiary_first_at,
        max(t.created_at) filter (where t.recipient_user_id = ${beneficiary}::text) as beneficiary_last_at
      from windows w
      left join transfers t
        on t.created_at < ${asOf}
       and t.created_at > ${asOf}::timestamptz - w.span
       and (t.sender_user_id = ${payer} or t.recipient_user_id = ${beneficiary}::text)
      group by w.label
    ),
    assessment_aggregates as (
      select w.label,
        count(a.id) filter (where a.device_id = ${device}::text)::int as device_count,
        coalesce(sum(a.amount_minor) filter (where a.device_id = ${device}::text), 0)::bigint as device_amount_minor,
        coalesce(max(a.amount_minor) filter (where a.device_id = ${device}::text), 0)::bigint as device_max_minor,
        min(a.occurred_at) filter (where a.device_id = ${device}::text) as device_first_at,
        max(a.occurred_at) filter (where a.device_id = ${device}::text) as device_last_at,
        count(a.id) filter (where a.merchant_id = ${merchant}::text)::int as merchant_count,
        coalesce(sum(a.amount_minor) filter (where a.merchant_id = ${merchant}::text), 0)::bigint as merchant_amount_minor,
        coalesce(max(a.amount_minor) filter (where a.merchant_id = ${merchant}::text), 0)::bigint as merchant_max_minor,
        min(a.occurred_at) filter (where a.merchant_id = ${merchant}::text) as merchant_first_at,
        max(a.occurred_at) filter (where a.merchant_id = ${merchant}::text) as merchant_last_at,
        count(a.id) filter (where a.ip_address = ${ip}::text)::int as ip_count,
        coalesce(sum(a.amount_minor) filter (where a.ip_address = ${ip}::text), 0)::bigint as ip_amount_minor,
        coalesce(max(a.amount_minor) filter (where a.ip_address = ${ip}::text), 0)::bigint as ip_max_minor,
        min(a.occurred_at) filter (where a.ip_address = ${ip}::text) as ip_first_at,
        max(a.occurred_at) filter (where a.ip_address = ${ip}::text) as ip_last_at,
        count(a.id) filter (where a.qr_id = ${qr}::text)::int as qr_count,
        coalesce(sum(a.amount_minor) filter (where a.qr_id = ${qr}::text), 0)::bigint as qr_amount_minor,
        coalesce(max(a.amount_minor) filter (where a.qr_id = ${qr}::text), 0)::bigint as qr_max_minor,
        min(a.occurred_at) filter (where a.qr_id = ${qr}::text) as qr_first_at,
        max(a.occurred_at) filter (where a.qr_id = ${qr}::text) as qr_last_at
      from windows w
      left join assessment_events a
        on a.occurred_at < ${asOf}
       and a.occurred_at > ${asOf}::timestamptz - w.span
       and (a.device_id = ${device}::text or a.merchant_id = ${merchant}::text
            or a.ip_address = ${ip}::text or a.qr_id = ${qr}::text)
      group by w.label
    )
    select
      t.label,
      t.payer_count, t.payer_amount_minor, t.payer_max_minor, t.payer_first_at, t.payer_last_at,
      t.beneficiary_count, t.beneficiary_amount_minor, t.beneficiary_max_minor,
      t.beneficiary_first_at, t.beneficiary_last_at,
      a.device_count, a.device_amount_minor, a.device_max_minor, a.device_first_at, a.device_last_at,
      a.merchant_count, a.merchant_amount_minor, a.merchant_max_minor, a.merchant_first_at, a.merchant_last_at,
      a.ip_count, a.ip_amount_minor, a.ip_max_minor, a.ip_first_at, a.ip_last_at,
      a.qr_count, a.qr_amount_minor, a.qr_max_minor, a.qr_first_at, a.qr_last_at
    from transfer_aggregates t
    join assessment_aggregates a using (label)
    order by array_position(array['1m','1h','24h','7d'], t.label)
  `);
  const transferRows = rowsOf(aggregateResult);
  const assessmentRows = transferRows;
  const byLabel = new Map<string, WindowRow>();
  const blank = (label: string): WindowRow => ({
    label,
    payerCount: 0,
    payerAmountMinor: 0,
    payerMaxMinor: 0,
    payerFirstAt: null,
    payerLastAt: null,
    beneficiaryCount: 0,
    beneficiaryAmountMinor: 0,
    beneficiaryMaxMinor: 0,
    beneficiaryFirstAt: null,
    beneficiaryLastAt: null,
    deviceCount: 0,
    deviceAmountMinor: 0,
    deviceMaxMinor: 0,
    deviceFirstAt: null,
    deviceLastAt: null,
    merchantCount: 0,
    merchantAmountMinor: 0,
    merchantMaxMinor: 0,
    merchantFirstAt: null,
    merchantLastAt: null,
    ipCount: 0,
    ipAmountMinor: 0,
    ipMaxMinor: 0,
    ipFirstAt: null,
    ipLastAt: null,
    qrCount: 0,
    qrAmountMinor: 0,
    qrMaxMinor: 0,
    qrFirstAt: null,
    qrLastAt: null,
  });
  for (const row of transferRows) {
    const label = String(row.label);
    const target = byLabel.get(label) ?? blank(label);
    target.payerCount = num(row.payer_count);
    target.payerAmountMinor = num(row.payer_amount_minor);
    target.payerMaxMinor = num(row.payer_max_minor);
    target.payerFirstAt = dateOrNull(row.payer_first_at);
    target.payerLastAt = dateOrNull(row.payer_last_at);
    target.beneficiaryCount = num(row.beneficiary_count);
    target.beneficiaryAmountMinor = num(row.beneficiary_amount_minor);
    target.beneficiaryMaxMinor = num(row.beneficiary_max_minor);
    target.beneficiaryFirstAt = dateOrNull(row.beneficiary_first_at);
    target.beneficiaryLastAt = dateOrNull(row.beneficiary_last_at);
    byLabel.set(label, target);
  }
  for (const row of assessmentRows) {
    const label = String(row.label);
    const target = byLabel.get(label) ?? blank(label);
    target.deviceCount = num(row.device_count);
    target.deviceAmountMinor = num(row.device_amount_minor);
    target.deviceMaxMinor = num(row.device_max_minor);
    target.deviceFirstAt = dateOrNull(row.device_first_at);
    target.deviceLastAt = dateOrNull(row.device_last_at);
    target.merchantCount = num(row.merchant_count);
    target.merchantAmountMinor = num(row.merchant_amount_minor);
    target.merchantMaxMinor = num(row.merchant_max_minor);
    target.merchantFirstAt = dateOrNull(row.merchant_first_at);
    target.merchantLastAt = dateOrNull(row.merchant_last_at);
    target.ipCount = num(row.ip_count);
    target.ipAmountMinor = num(row.ip_amount_minor);
    target.ipMaxMinor = num(row.ip_max_minor);
    target.ipFirstAt = dateOrNull(row.ip_first_at);
    target.ipLastAt = dateOrNull(row.ip_last_at);
    target.qrCount = num(row.qr_count);
    target.qrAmountMinor = num(row.qr_amount_minor);
    target.qrMaxMinor = num(row.qr_max_minor);
    target.qrFirstAt = dateOrNull(row.qr_first_at);
    target.qrLastAt = dateOrNull(row.qr_last_at);
    byLabel.set(label, target);
  }
  return [...byLabel.values()];
}

async function loadBurstMedianGapMs(
  executor: VelocityRowExecutor,
  asOf: Date,
  payerId: string,
): Promise<number | null> {
  const result = await executor.execute(sql`
    select percentile_cont(0.5) within group (order by gap_ms) as median_gap
    from (
      select extract(epoch from (created_at - lag(created_at) over (order by created_at, id))) * 1000 as gap_ms
      from transfers
      where sender_user_id = ${payerId}
        and created_at < ${asOf}
        and created_at > ${asOf}::timestamptz - interval '1 hour'
    ) gaps
    where gap_ms is not null
  `);
  const [row] = rowsOf(result);
  return row && row.median_gap !== null && row.median_gap !== undefined
    ? num(row.median_gap)
    : null;
}

async function loadLinks(
  executor: VelocityRowExecutor,
  asOf: Date,
  subject: VelocitySubject,
  linkWindowMs: number,
  windowLabel: string,
): Promise<CrossEntityLink[]> {
  const since = new Date(asOf.getTime() - linkWindowMs);
  const links: CrossEntityLink[] = [];
  if (subject.deviceId) {
    const result = await executor.execute(sql`
      select count(distinct actor_user_id)::int as payers
      from fraud_assessments
      where device_id = ${subject.deviceId}
        and coalesce(event_time, created_at) < ${asOf}
        and coalesce(event_time, created_at) > ${since}::timestamptz
    `);
    const payers = num(rowsOf(result)[0]?.payers);
    if (payers >= 2) {
      links.push({
        kind: "device_across_payers",
        sharedIdHash: hashEntityId(subject.deviceId),
        distinctPayers: payers,
        window: windowLabel,
      });
    }
  }
  if (subject.beneficiaryId) {
    const result = await executor.execute(sql`
      select count(distinct sender_user_id)::int as payers
      from transfers
      where recipient_user_id = ${subject.beneficiaryId}
        and created_at < ${asOf}
        and created_at > ${since}::timestamptz
    `);
    const payers = num(rowsOf(result)[0]?.payers);
    if (payers >= 2) {
      links.push({
        kind: "beneficiary_across_payers",
        sharedIdHash: hashEntityId(subject.beneficiaryId),
        distinctPayers: payers,
        window: windowLabel,
      });
    }
  }
  if (subject.ip) {
    const result = await executor.execute(sql`
      select count(distinct actor_user_id)::int as payers
      from fraud_assessments
      where ip_address = ${subject.ip}
        and coalesce(event_time, created_at) < ${asOf}
        and coalesce(event_time, created_at) > ${since}::timestamptz
    `);
    const payers = num(rowsOf(result)[0]?.payers);
    if (payers >= 2) {
      links.push({
        kind: "ip_across_payers",
        sharedIdHash: hashEntityId(subject.ip),
        distinctPayers: payers,
        window: windowLabel,
      });
    }
  }
  return links.sort((a, b) =>
    a.kind === b.kind ? (a.sharedIdHash < b.sharedIdHash ? -1 : 1) : a.kind < b.kind ? -1 : 1,
  );
}

function entityWindows(
  row: (label: string) => WindowRow,
  windows: readonly WindowSpec[],
  count: (row: WindowRow) => number,
  amount: (row: WindowRow) => number,
  max: (row: WindowRow) => number,
  first: (row: WindowRow) => Date | null,
  last: (row: WindowRow) => Date | null,
): Record<string, EntityWindowAggregate> {
  const out: Record<string, EntityWindowAggregate> = {};
  for (const spec of windows) {
    const window = row(spec.label);
    out[spec.label] = aggregate(
      spec.label,
      count(window),
      toMinorDzd(amount(window)),
      toMinorDzd(max(window)),
      first(window),
      last(window),
    );
  }
  return out;
}

function burstFrom(row: WindowRow, medianGapMs: number | null): BurstShape {
  const spanMs =
    row.payerFirstAt && row.payerLastAt
      ? Math.max(0, row.payerLastAt.getTime() - row.payerFirstAt.getTime())
      : 0;
  const amountDzd = toMinorDzd(row.payerAmountMinor);
  return {
    count: row.payerCount,
    amountDzd,
    spanMs,
    medianInterArrivalMs: medianGapMs,
    amountPerMinute: amountDzd / Math.max(spanMs / 60_000, 1),
  };
}

/**
 * Load the point-in-time snapshot for one payment subject.
 *
 * Payer/beneficiary windows come from `transfers`; device/merchant/IP/QR
 * windows come from `fraud_assessments`. Every window is `(asOf - span, asOf)`.
 */
export async function loadVelocitySnapshot(
  executor: VelocityRowExecutor,
  input: VelocityLoadInput,
): Promise<LoadedVelocity> {
  const asOf = parseInstant(input.asOf);
  const windows = input.windows ?? DEFAULT_VELOCITY_WINDOWS;
  assertSupportedWindows(windows);
  const linkWindow = input.linkWindow ?? "1h";
  const linkSpec =
    windows.find((spec) => spec.label === linkWindow) ??
    DEFAULT_VELOCITY_WINDOWS.find((spec) => spec.label === linkWindow)!;
  const subject = input.subject;
  const rows = await loadWindowRows(executor, asOf, subject);
  const byLabel = new Map(rows.map((row) => [row.label, row]));
  const windowRow = (label: string): WindowRow => {
    const found = byLabel.get(label);
    if (!found) throw new Error(`Velocity window ${label} was not returned by the database`);
    return found;
  };

  const entities: EntityVelocity[] = [];
  const pushEntity = (
    entity: VelocityEntity,
    rawId: string | null | undefined,
    count: (row: WindowRow) => number,
    amount: (row: WindowRow) => number,
    max: (row: WindowRow) => number,
    first: (row: WindowRow) => Date | null,
    last: (row: WindowRow) => Date | null,
  ) => {
    if (typeof rawId !== "string" || rawId.trim().length === 0) return;
    entities.push({
      entity,
      entityIdHash: hashEntityId(rawId),
      windows: entityWindows(windowRow, windows, count, amount, max, first, last),
    });
  };
  pushEntity(
    "payer",
    subject.payerId,
    (row) => row.payerCount,
    (row) => row.payerAmountMinor,
    (row) => row.payerMaxMinor,
    (row) => row.payerFirstAt,
    (row) => row.payerLastAt,
  );
  pushEntity(
    "beneficiary",
    subject.beneficiaryId,
    (row) => row.beneficiaryCount,
    (row) => row.beneficiaryAmountMinor,
    (row) => row.beneficiaryMaxMinor,
    (row) => row.beneficiaryFirstAt,
    (row) => row.beneficiaryLastAt,
  );
  pushEntity(
    "device",
    subject.deviceId,
    (row) => row.deviceCount,
    (row) => row.deviceAmountMinor,
    (row) => row.deviceMaxMinor,
    (row) => row.deviceFirstAt,
    (row) => row.deviceLastAt,
  );
  pushEntity(
    "merchant",
    subject.merchantId,
    (row) => row.merchantCount,
    (row) => row.merchantAmountMinor,
    (row) => row.merchantMaxMinor,
    (row) => row.merchantFirstAt,
    (row) => row.merchantLastAt,
  );
  pushEntity(
    "ip",
    subject.ip,
    (row) => row.ipCount,
    (row) => row.ipAmountMinor,
    (row) => row.ipMaxMinor,
    (row) => row.ipFirstAt,
    (row) => row.ipLastAt,
  );
  pushEntity(
    "qr",
    subject.qrId,
    (row) => row.qrCount,
    (row) => row.qrAmountMinor,
    (row) => row.qrMaxMinor,
    (row) => row.qrFirstAt,
    (row) => row.qrLastAt,
  );

  const medianGapMs = subject.payerId
    ? await loadBurstMedianGapMs(executor, asOf, subject.payerId)
    : null;
  const burst = burstFrom(windowRow("1h"), medianGapMs);
  const crossEntityLinks = await loadLinks(executor, asOf, subject, linkSpec.ms, linkWindow);

  const snapshot: VelocitySnapshot = {
    asOf: asOf.toISOString(),
    entities,
    burst,
    crossEntityLinks,
  };
  const entityWindow = (entity: VelocityEntity, label: string): EntityWindowAggregate | null =>
    snapshot.entities.find((entry) => entry.entity === entity)?.windows[label] ?? null;
  const sharedDevice = crossEntityLinks.find((link) => link.kind === "device_across_payers");
  const sharedIp = crossEntityLinks.find((link) => link.kind === "ip_across_payers");
  const sharedBeneficiary = crossEntityLinks.find(
    (link) => link.kind === "beneficiary_across_payers",
  );
  const payerWindow1h = entityWindow("payer", "1h");
  const policyValues: Record<string, number> = {
    payer_txn_count_1h: payerWindow1h?.count ?? 0,
    payer_amount_sum_1h: payerWindow1h?.amountDzd ?? 0,
    payer_avg_amount_1h:
      payerWindow1h && payerWindow1h.count > 0 ? payerWindow1h.amountDzd / payerWindow1h.count : 0,
    payer_txn_count_1m: entityWindow("payer", "1m")?.count ?? 0,
    payer_txn_count_24h: entityWindow("payer", "24h")?.count ?? 0,
    payer_txn_count_7d: entityWindow("payer", "7d")?.count ?? 0,
    device_txn_count_1h: entityWindow("device", "1h")?.count ?? 0,
    device_txn_count_24h: entityWindow("device", "24h")?.count ?? 0,
    device_txn_count_7d: entityWindow("device", "7d")?.count ?? 0,
    merchant_txn_count_1h: entityWindow("merchant", "1h")?.count ?? 0,
    merchant_txn_count_24h: entityWindow("merchant", "24h")?.count ?? 0,
    merchant_txn_count_7d: entityWindow("merchant", "7d")?.count ?? 0,
    beneficiary_txn_count_1h: entityWindow("beneficiary", "1h")?.count ?? 0,
    beneficiary_txn_count_7d: entityWindow("beneficiary", "7d")?.count ?? 0,
    beneficiary_distinct_payers: sharedBeneficiary?.distinctPayers ?? 0,
    ip_txn_count_1h: entityWindow("ip", "1h")?.count ?? 0,
    ip_txn_count_7d: entityWindow("ip", "7d")?.count ?? 0,
    qr_txn_count_1h: entityWindow("qr", "1h")?.count ?? 0,
    qr_txn_count_7d: entityWindow("qr", "7d")?.count ?? 0,
    burst_count: burst.count,
    burst_span_ms: burst.spanMs,
    burst_median_gap_ms: burst.medianInterArrivalMs ?? 0,
    burst_amount_per_minute: burst.amountPerMinute,
    velocity_shared_device_payers: sharedDevice?.distinctPayers ?? 0,
    velocity_shared_ip_payers: sharedIp?.distinctPayers ?? 0,
    velocity_cross_entity_links: crossEntityLinks.length,
    velocity_max_7d: Math.max(
      entityWindow("payer", "7d")?.count ?? 0,
      entityWindow("device", "7d")?.count ?? 0,
      entityWindow("merchant", "7d")?.count ?? 0,
    ),
  };

  return {
    snapshot,
    policyValues,
    windowDefinition: {
      asOf: asOf.toISOString(),
      bounds: "(asOf - span, asOf)",
      windows: windows.map((spec) => ({ label: spec.label, ms: spec.ms })),
      linkWindow,
      sources: ["transfers", "fraud_assessments"],
    },
  };
}
