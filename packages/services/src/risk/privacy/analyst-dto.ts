// Role-based projection of an analyst case for transport and UI.
//
// The analyst queue row carries payer/merchant ids, a device id and an IP
// address. Those raw values must not reach a JSON DTO or a screen: the same
// `redactForRole` matrix used by exports classifies each field and returns
// identifiers masked (analyst/auditor) or hashed (supervisor) only.
//
// Pure module: no DB, network or framework imports.

import { redactForRole, type RedactionRole } from "./retention";

/** Role used for a case projection; the customer role is never allowed. */
export type CaseProjectionRole = "analyst" | "auditor" | "supervisor";

/** Shape of the case fields the queue exposes, before projection. */
export interface AnalystCaseRecord {
  queueId: string;
  txnId: string;
  decision: string;
  recommendedAction: string | null;
  score: number | null;
  amountMinor: number | null;
  currency: string | null;
  payerUserId: string | null;
  merchantId: string | null;
  deviceId: string | null;
  ipAddress: string | null;
  reasonCodes: readonly string[];
  notes: string | null;
  flaggedAt: string | Date;
}

export const ANALYST_CASE_FIELDS = [
  "queueId",
  "txnId",
  "decision",
  "recommendedAction",
  "score",
  "amountMinor",
  "currency",
  "payerUserId",
  "merchantId",
  "deviceId",
  "ipAddress",
  "reasonCodes",
  "notes",
  "flaggedAt",
] as const satisfies readonly (keyof AnalystCaseRecord)[];

/**
 * Map an application role to the projection role, or null when the role has
 * no case access at all (the permission check is separate, in `safety/rbac`).
 */
export function caseProjectionRoleFor(role: string | null | undefined): CaseProjectionRole | null {
  if (role === "analyst") return "analyst";
  if (role === "auditor") return "auditor";
  if (role === "admin" || role === "superAdmin") return "supervisor";
  return null;
}

/**
 * Project a case down to what `role` may see. Identifiers are never returned
 * raw: analyst/auditor get a mask, supervisor gets a one-way hash. Secret-like
 * fields are dropped for every role by `redactForRole`.
 */
export function projectAnalystCase<T extends AnalystCaseRecord>(
  record: T,
  role: CaseProjectionRole,
  pepper?: string,
): Partial<T> {
  const fields = ANALYST_CASE_FIELDS as readonly (keyof T)[];
  const projected = redactForRole(
    record as unknown as T & Record<string, unknown>,
    role satisfies RedactionRole,
    fields,
    pepper,
  );
  return projected as Partial<T>;
}
