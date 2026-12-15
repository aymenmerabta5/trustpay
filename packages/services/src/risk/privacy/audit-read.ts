// Audited reads of sensitive data.
//
// Mutations are already audited by the ledger/risk services; privacy reviews
// also require that privileged *reads* and exports are attributable. The
// helper records field names and purpose only, never a value, so the audit log
// itself cannot become a copy of the personal data it protects.
//
// Pure module: the audit sink is a caller-supplied port.

export const SENSITIVE_READ_ACTION = "privacy.sensitive_read";

export interface SensitiveReadAuditPort {
  record(entry: {
    actorUserId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    meta?: Record<string, unknown>;
  }): Promise<void>;
}

export interface SensitiveReadEntry {
  actorUserId: string | null;
  /** Why the data was read, e.g. "dispute_evidence" or "analyst_case_review". */
  purpose: string;
  entityType: string;
  entityId?: string | null;
  /** Role used for the read (never a secret). */
  role?: string | null;
  /** Field names returned to the caller; values are never recorded. */
  fields?: readonly string[];
}

/**
 * Append one `privacy.sensitive_read` audit entry. Failures are the caller's
 * decision: pass through so a compliance-critical read can fail closed.
 */
export async function auditSensitiveRead(
  port: SensitiveReadAuditPort,
  entry: SensitiveReadEntry,
): Promise<void> {
  await port.record({
    actorUserId: entry.actorUserId,
    action: SENSITIVE_READ_ACTION,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    meta: {
      purpose: entry.purpose,
      role: entry.role ?? null,
      fieldCount: entry.fields?.length ?? 0,
      fields: (entry.fields ?? []).map(String),
    },
  });
}
