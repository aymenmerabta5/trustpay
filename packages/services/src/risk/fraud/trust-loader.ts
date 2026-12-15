// Database loader for the trust-signal inputs.
//
// `trust-signals.ts` stays pure: it receives history, never rows. This module
// performs the real lookups, every one of them point-in-time correct:
//   - contacts            -> trusted-beneficiary relationship and first-seen,
//                            only when the contact existed (and was last
//                            edited) strictly before the payment
//   - transfers           -> beneficiary transaction volume, bounded by asOf
//   - merchants           -> registry status, only trusted when the row was
//                            last updated before asOf (a later edit makes the
//                            historical status unknown, never "active")
//   - disputes            -> 30-day merchant complaint count
//   - transfers           -> 30-day merchant transaction count (the complaint
//                            rate denominator is transactions, not assessments)
//   - analyst_queue       -> confirmed-fraud dispositions that were decided
//                            before asOf, one per payment
//   - sessions            -> device binding (a real session fingerprint)
//   - sim_change_events   -> latest SIM change before asOf
//   - device_attestations -> server-verified attestation verdict
//
// A missing source is reported in `notes`; it is never silently treated as
// trust.

import { createHash } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";

import type {
  BeneficiaryHistory,
  DeviceIntegritySignals,
  MerchantReputation,
  MerchantTrustTier,
} from "./trust-signals";

export interface TrustRowExecutor {
  execute(query: SQL): Promise<unknown>;
}

export interface TrustLoadInput {
  payerUserId: string;
  /** QR payments are merchant-presented, so the merchant owner is the counterparty. */
  merchantId?: string | null;
  deviceId?: string | null;
  /** Request fingerprint used to bind a device to a real session. */
  userAgent?: string | null;
  ipAddress?: string | null;
  /** Integrity hints derived server-side from the request (user agent). */
  integrity?: DeviceIntegritySignals | null;
  asOf: Date;
}

export interface LoadedTrustInput {
  device: { bindingId: string | null; boundAt: Date | null };
  simChangedAt: Date | null;
  integrity: DeviceIntegritySignals;
  beneficiary: BeneficiaryHistory | null;
  merchant: MerchantReputation | null;
  /** Resolved counterparty user id (merchant owner), when one exists. */
  counterpartyUserId: string | null;
  /** Why a field is absent, for the persisted explanation. */
  notes: string[];
}

function rowsOf(result: unknown): Record<string, unknown>[] {
  if (Array.isArray(result)) return result as Record<string, unknown>[];
  if (result && typeof result === "object" && Array.isArray((result as { rows?: unknown }).rows)) {
    return (result as { rows: Record<string, unknown>[] }).rows;
  }
  throw new Error("Unexpected SQL result shape for trust lookups");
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

function idOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function deviceHashOf(deviceId: string): string {
  return createHash("sha256").update(deviceId, "utf8").digest("hex");
}

const COMPLAINT_WINDOW_MS = 30 * 86_400_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MERCHANT_COMPLAINT_RATE_WATCH = 0.05;
const MERCHANT_COMPLAINT_RATE_HIGH = 0.1;

/**
 * Merchant tier from measured complaints/volume, not from the current status
 * alone: a suspended merchant is high risk, a merchant with a bad complaint
 * rate is watched or high risk even while its status says active.
 */
export function merchantTrustTier(input: {
  status: string;
  complaints: number;
  transactions: number;
}): MerchantTrustTier {
  if (input.status === "suspended" || input.status === "banned") return "high_risk";
  const rate =
    input.transactions > 0 ? input.complaints / input.transactions : input.complaints > 0 ? 1 : 0;
  if (rate >= MERCHANT_COMPLAINT_RATE_HIGH) return "high_risk";
  if (rate >= MERCHANT_COMPLAINT_RATE_WATCH) return "watch";
  if (input.status === "active") return "trusted";
  return "standard";
}

/** Real trust history for one payment. Never returns a raw identifier signal. */
export async function loadTrustInputs(
  executor: TrustRowExecutor,
  input: TrustLoadInput,
): Promise<LoadedTrustInput> {
  const notes: string[] = [];
  const since30d = new Date(input.asOf.getTime() - COMPLAINT_WINDOW_MS);

  let counterpartyUserId: string | null = null;
  let merchant: MerchantReputation | null = null;
  if (input.merchantId && UUID_PATTERN.test(input.merchantId)) {
    const result = await executor.execute(sql`
      select owner_user_id, status, updated_at
      from merchants
      where id = ${input.merchantId}
      limit 1
    `);
    const [row] = rowsOf(result);
    if (row) {
      counterpartyUserId = idOrNull(row.owner_user_id);
      const updatedAt = dateOrNull(row.updated_at);
      // Point-in-time: a merchant row edited after asOf no longer describes
      // the merchant as of the payment. Treat its status as unknown.
      const status =
        updatedAt !== null && updatedAt.getTime() >= input.asOf.getTime()
          ? "unknown"
          : String(row.status ?? "");
      if (status === "unknown") notes.push("merchant_status_after_asof");
      const [volume] = rowsOf(
        await executor.execute(sql`
          select
            (select count(*) from disputes
              where merchant_id = ${input.merchantId}
                and created_at >= ${since30d} and created_at < ${input.asOf})::int as complaints,
            (select count(*) from transfers t
              join merchants m on m.owner_user_id = t.recipient_user_id
              where m.id = ${input.merchantId}
                and t.created_at >= ${since30d} and t.created_at < ${input.asOf})::int as transactions
        `),
      );
      const complaints = num(volume?.complaints);
      const transactions = num(volume?.transactions);
      merchant = {
        id: input.merchantId,
        trustTier: merchantTrustTier({ status, complaints, transactions }),
        trusted: status === "active",
        complaintCount30d: complaints,
        txnCount30d: transactions,
      };
    } else {
      notes.push("merchant_not_found");
    }
  }

  let beneficiary: BeneficiaryHistory | null = null;
  if (counterpartyUserId) {
    const [row] = rowsOf(
      await executor.execute(sql`
        select
          (select created_at from contacts
            where user_id = ${input.payerUserId}
              and contact_user_id = ${counterpartyUserId}
              and created_at < ${input.asOf}
            limit 1) as contact_since,
          (select updated_at from contacts
            where user_id = ${input.payerUserId}
              and contact_user_id = ${counterpartyUserId}
              and created_at < ${input.asOf}
            limit 1) as contact_updated_at,
          (select is_trusted from contacts
            where user_id = ${input.payerUserId}
              and contact_user_id = ${counterpartyUserId}
              and created_at < ${input.asOf}
            limit 1) as contact_trusted,
          (select count(*) from transfers
            where sender_user_id = ${input.payerUserId}
              and recipient_user_id = ${counterpartyUserId}
              and created_at < ${input.asOf})::int as txn_count,
          (select min(created_at) from transfers
            where sender_user_id = ${input.payerUserId}
              and recipient_user_id = ${counterpartyUserId}
              and created_at < ${input.asOf}) as first_transfer_at,
          (select count(distinct aq.txn_id) from analyst_queue aq
            join fraud_assessments fa on fa.id = aq.assessment_id
            where fa.beneficiary_id = ${counterpartyUserId}
              and aq.disposition = 'confirmed_fraud'
              and coalesce(aq.decided_at, aq.flagged_at) < ${input.asOf})::int as confirmed_fraud
      `),
    );
    const contactSince = dateOrNull(row?.contact_since);
    const contactUpdated = dateOrNull(row?.contact_updated_at);
    // The trusted flag is current state: only trust it if the contact was not
    // edited after the payment. Otherwise fall back to "known, not trusted".
    const contactTrusted =
      row?.contact_trusted === true &&
      contactSince !== null &&
      (contactUpdated === null || contactUpdated.getTime() < input.asOf.getTime());
    const firstSeenAt = contactSince ?? dateOrNull(row?.first_transfer_at);
    beneficiary = {
      id: counterpartyUserId,
      firstSeenAt,
      txnCount: num(row?.txn_count),
      confirmedFraudCount: num(row?.confirmed_fraud),
      trusted: contactTrusted,
    };
    if (!firstSeenAt) notes.push("beneficiary_first_seen_unknown");
  } else {
    notes.push("no_counterparty");
  }

  // Device binding comes from a real session fingerprint, never from the
  // client's claim about its own device.
  let device: { bindingId: string | null; boundAt: Date | null } = {
    bindingId: null,
    boundAt: null,
  };
  if (input.deviceId) {
    const [row] = rowsOf(
      await executor.execute(sql`
        select min(created_at) as bound_at
        from sessions
        where user_id = ${input.payerUserId}
          and created_at < ${input.asOf}
          and (
            (${input.userAgent ?? null}::text is not null and user_agent = ${input.userAgent ?? null})
            or (${input.ipAddress ?? null}::text is not null and ip_address = ${input.ipAddress ?? null})
          )
      `),
    );
    const boundAt = dateOrNull(row?.bound_at);
    if (boundAt) {
      device = { bindingId: input.deviceId, boundAt };
    } else {
      notes.push("device_not_bound_to_session");
    }
  } else {
    notes.push("no_device");
  }

  // Server-verified attestation verdict for this device, valid at asOf.
  const integrity: DeviceIntegritySignals = {
    attested: false,
    emulator: input.integrity?.emulator === true,
    rooted: input.integrity?.rooted === true,
    hookDetected: input.integrity?.hookDetected === true,
  };
  if (input.deviceId) {
    const [row] = rowsOf(
      await executor.execute(sql`
        select attested from device_attestations
        where device_hash = ${deviceHashOf(input.deviceId)}
          and verified_at < ${input.asOf}
          and (expires_at is null or expires_at > ${input.asOf})
        order by verified_at desc
        limit 1
      `),
    );
    integrity.attested = row?.attested === true;
    if (row === undefined) notes.push("no_attestation_verdict");
  }

  const [simRow] = rowsOf(
    await executor.execute(sql`
      select max(changed_at) as changed_at
      from sim_change_events
      where user_id = ${input.payerUserId}
        and changed_at < ${input.asOf}
    `),
  );
  const simChangedAt = dateOrNull(simRow?.changed_at);
  if (!simChangedAt) notes.push("no_sim_change_event");

  return {
    device,
    simChangedAt,
    integrity,
    beneficiary,
    merchant,
    counterpartyUserId,
    notes,
  };
}
